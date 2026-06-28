export interface OSPermissions {
    accessibility: boolean;
    microphone: boolean;
}

export async function checkPermissions(): Promise<OSPermissions> {
    try {
        return await window.electronAPI.invoke("check_permissions");
    } catch {
        return { accessibility: true, microphone: true };
    }
}

export async function requestMicrophone(): Promise<void> {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach(track => track.stop());
    } catch {
        /* permission denied or unsupported — silently ignored */
    }
}

export async function openMicrophoneSettings(): Promise<void> {
    try {
        await window.electronAPI.invoke("open_microphone_settings");
    } catch {
        /* unsupported platform — silently ignored */
    }
}

export async function openAccessibilitySettings(): Promise<void> {
    try {
        await window.electronAPI.invoke("open_accessibility_settings");
    } catch {
        /* unsupported platform — silently ignored */
    }
}
