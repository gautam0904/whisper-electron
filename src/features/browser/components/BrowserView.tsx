import { useCallback, useEffect, useRef, useState } from "react";
import { useSettingsStore } from "../../settings/index";
import { useAppStore, APP_SCREEN } from "../../../shared/stores/appStore";
import { useOverlayStore } from "../../overlay/store/overlayStore";
import { useSpeechRecognition } from "../hooks/useSpeechRecognition";
import BrowserToolbar from "./BrowserToolbar";
import AudioBar from "./AudioBar";
import "./BrowserView.css";


interface BrowserViewProps {
    onClose: () => void;
}

export default function BrowserView({ onClose }: BrowserViewProps) {
    const { providers, activeProviderId, setActiveProvider } = useSettingsStore();
    const activeProvider = providers.find((p) => p.id === activeProviderId);
    const setScreen = useAppStore((s) => s.setScreen);

    const { context, autoSubmit, resumeMode } = useOverlayStore();
    const [status, setStatus] = useState<"idle" | "loading" | "open">("idle");
    const [currentUrl, setCurrentUrl] = useState<string | null>(null);
    const [partialText, setPartialText] = useState("");
    const webviewRef = useRef<any>(null);

    const handleSpeechResult = async (text: string, isFinal: boolean) => {
        if (!isFinal) {
            setPartialText(text);
            return;
        }
        
        setPartialText("");
        
        let promptText = "";

        if (isFinal && resumeMode) {
            if (context.resume.active && context.resume.text) {
                promptText += `[RESUME CONTEXT - ACTIVE]\\n"${context.resume.text}"\\n\\n`;
            }
            if (context.jobDescription.active && context.jobDescription.text) {
                promptText += `[JOB DESCRIPTION - ACTIVE]\\n"${context.jobDescription.text}"\\n\\n`;
            }
            if (context.company.active && context.company.text) {
                promptText += `[COMPANY CONTEXT - ACTIVE]\\n"${context.company.text}"\\n\\n`;
            }
        }

        promptText += isFinal && promptText ? `QUESTION: "${text}"` : text;

        if (webviewRef.current) {
            console.log(`[STT] Injecting text into webview (final: ${isFinal}):`, promptText);
            // Add a trailing space so sequential sentences don't stick together!
            const escapedText = promptText.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + " ";
            const defaultSubmit = "button[data-testid='send-button'], button[type='submit'], .absolute.p-1.rounded-md.text-white.bottom-1\\\\.5.right-1\\\\.5";
            const btnSelector = activeProvider?.id === "custom" ? (activeProvider as any).submitSelector || defaultSubmit : defaultSubmit;

            const jsCode = `
            (function() {
                try {
                let el = document.querySelector("${activeProvider?.id === 'custom' ? ((activeProvider as any).inputSelector || '#prompt-textarea') : '#prompt-textarea'}");
                if (!el && "${activeProvider?.id}" !== "custom") {
                    el = document.querySelector("textarea, [contenteditable='true'], .ql-editor");
                }
                if (!el) return false;
                
                if (el.isContentEditable) {
                    el.focus();
                    
                    // Simulate a physical paste event (works perfectly for ChatGPT's Prosemirror editor)
                    const dataTransfer = new DataTransfer();
                    dataTransfer.setData('text/plain', "${escapedText}");
                    const pasteEvent = new ClipboardEvent('paste', {
                        bubbles: true,
                        cancelable: true,
                        clipboardData: dataTransfer
                    });
                    el.dispatchEvent(pasteEvent);
                    
                    // Fallback to execCommand if the paste event was ignored
                    setTimeout(() => {
                        if (!el.textContent.includes("${escapedText.substring(0, 5)}")) {
                            const selection = window.getSelection();
                            if (selection) {
                                const range = document.createRange();
                                range.selectNodeContents(el);
                                range.collapse(false);
                                selection.removeAllRanges();
                                selection.addRange(range);
                            }
                            document.execCommand('insertText', false, "${escapedText}");
                        }
                    }, 50);
                    
                } else {
                    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
                    if (nativeInputValueSetter) {
                        nativeInputValueSetter.call(el, "${escapedText}");
                    } else {
                        el.value = "${escapedText}";
                    }
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                    el.dispatchEvent(new Event('change', { bubbles: true }));
                }
                
                if (${isFinal ? autoSubmit : false}) {
                    setTimeout(() => {
                    const btn = document.querySelector("${btnSelector}");
                    if (btn && !btn.disabled) {
                        btn.click();
                    } else {
                        const enterEvent = new KeyboardEvent('keydown', {
                        bubbles: true, cancelable: true, key: 'Enter', code: 'Enter', keyCode: 13
                        });
                        el.dispatchEvent(enterEvent);
                    }
                    }, 150);
                }
                return true;
                } catch (e) {
                return false;
                }
            })();
            `;

            try {
                webviewRef.current.focus();
                webviewRef.current.executeJavaScript(jsCode);
            } catch (err) {
                console.error("Injection failed:", err);
            }
        }
    };

    const {
        isListening,
        volume,
        errorState,
        startSpeech,
        stopSpeech,
    } = useSpeechRecognition(handleSpeechResult);

    const toggleListen = () => {
        if (isListening) stopSpeech();
        else startSpeech();
    };

    const handleClose = useCallback(() => {
        setCurrentUrl(null);
        setStatus("idle");
        onClose();
    }, [onClose]);

    const handleRefresh = useCallback(() => {
        if (webviewRef.current) {
            webviewRef.current.reload();
        }
    }, []);

    const handleSwitchAI = useCallback(
        (providerId: string) => {
            setActiveProvider(providerId);
            const provider = providers.find((p) => p.id === providerId);
            if (provider?.url) {
                setStatus("loading");
                setCurrentUrl(provider.url);
            }
        },
        [providers, setActiveProvider],
    );

    useEffect(() => {
        if (activeProvider?.url && activeProviderId) {
            setStatus("loading");
            setCurrentUrl(activeProvider.url);
        }
    }, [activeProvider, activeProviderId]);

    useEffect(() => {
        const webview = webviewRef.current;
        if (!webview) return;
        
        const didFinishLoad = () => {
            setStatus("open");
        };
        
        const handleDomReady = () => {
            // Remove electron user agent once the webview API is injected
            try {
                const originalUA = webview.getUserAgent();
                webview.setUserAgent(originalUA.replace(/Electron\/\S+/, '').replace(/whisper-electron\/\S+/, ''));
            } catch (e) {
                console.error("Failed to set user agent", e);
            }
        };

        webview.addEventListener('dom-ready', handleDomReady);
        webview.addEventListener('did-finish-load', didFinishLoad);
        
        return () => {
            webview.removeEventListener('dom-ready', handleDomReady);
            webview.removeEventListener('did-finish-load', didFinishLoad);
        };
    }, [currentUrl]);

    return (
        <div className="browser-view">
            <div style={{ display: "flex", flexDirection: "column", width: "100%", flexShrink: 0, zIndex: 9999 }}>
                <BrowserToolbar
                    onBack={handleClose}
                    onRefresh={handleRefresh}
                    onSwitchAI={handleSwitchAI}
                    onOpenSettings={() => setScreen(APP_SCREEN.SETTINGS)}
                />
                 <AudioBar
                    isListening={isListening}
                    volume={volume}
                    errorState={errorState}
                    onToggleListen={toggleListen}
                />
            </div>

            {currentUrl ? (
                <div style={{ flex: 1, display: "flex", backgroundColor: "#fff", position: "relative" }}>
                    <webview 
                        key={currentUrl}
                        ref={webviewRef} 
                        src={currentUrl} 
                        style={{ width: "100%", height: "100%" }} 
                        allowpopups={"true" as any}
                    />
                    
                    {status !== "open" && (
                        <div style={{
                            position: "absolute",
                            top: 0, left: 0, right: 0, bottom: 0,
                            backgroundColor: "var(--color-bg)",
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                            zIndex: 10
                        }}>
                            <div className="spinner" style={{ marginBottom: "16px" }} />
                            <span style={{ color: "var(--color-text-secondary)" }}>Loading {activeProvider?.name}...</span>
                        </div>
                    )}

                    {partialText && (
                        <div style={{
                            position: "absolute",
                            bottom: "24px",
                            left: "50%",
                            transform: "translateX(-50%)",
                            backgroundColor: "rgba(0, 0, 0, 0.75)",
                            color: "white",
                            padding: "12px 24px",
                            borderRadius: "24px",
                            fontSize: "14px",
                            fontWeight: 500,
                            maxWidth: "80%",
                            textAlign: "center",
                            boxShadow: "0 8px 32px rgba(0,0,0,0.2)",
                            backdropFilter: "blur(8px)",
                            zIndex: 100,
                            pointerEvents: "none"
                        }}>
                            {partialText}
                            <span className="spinner" style={{ display: "inline-block", width: "12px", height: "12px", marginLeft: "8px", borderTopColor: "transparent" }}></span>
                        </div>
                    )}
                </div>
            ) : (
                <div className="browser-empty">
                    <span className="empty-hint">Select an AI provider to start</span>
                </div>
            )}
        </div>
    );
}
