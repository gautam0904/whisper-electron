import { create } from 'zustand';

export interface AIProvider {
    id: string;
    name: string;
    url: string;
    jsInjectionScript: string;
}

export interface SettingsState {
    providers: AIProvider[];
    activeProviderId: string | null;
    resumeText: string;
    isResumeModeActive: boolean;
    opacity: number;
    fontSize: number;
    fontFamily: string;
    jobDescription: string;
    companyDetails: string;
    sttEngine: 'vosk';
    error: string | null;
}

export interface SettingsActions {
    initStore: () => Promise<void>;
    addProvider: (provider: AIProvider) => void;
    updateProvider: (id: string, updates: Partial<AIProvider>) => void;
    deleteProvider: (id: string) => void;
    setActiveProvider: (id: string) => void;
    setResumeText: (text: string) => void;
    setResumeModeActive: (active: boolean) => void;
    setOpacity: (opacity: number) => void;
    setFontSize: (size: number) => void;
    setFontFamily: (family: string) => void;
    setJobDescription: (text: string) => void;
    setCompanyDetails: (text: string) => void;
    setSttEngine: (engine: 'vosk') => void;
    reset: () => void;
}

const DEFAULT_PROVIDERS: AIProvider[] = [
    {
        id: 'chatgpt',
        name: 'ChatGPT',
        url: 'https://chat.openai.com',
        jsInjectionScript: 'document.querySelector("textarea").value = __PROMPT__; document.querySelector("button[data-testid=\'send-button\']").click();'
    },
    {
        id: 'gemini',
        name: 'Gemini',
        url: 'https://gemini.google.com',
        jsInjectionScript: 'let el = document.querySelector(".ql-editor"); if(el) { el.innerText = __PROMPT__; }'
    }
];

const initialState: SettingsState = {
    providers: DEFAULT_PROVIDERS,
    activeProviderId: 'chatgpt',
    resumeText: '',
    isResumeModeActive: false,
    opacity: 0.85,
    fontSize: 15,
    fontFamily: 'sans-serif',
    jobDescription: '',
    companyDetails: '',
    sttEngine: 'vosk',
    error: null,
};

export const useSettingsStore = create<SettingsState & SettingsActions>((set, get) => ({
    ...initialState,
    initStore: async () => {
        try {
            const savedProviders = await window.electronAPI.invoke('store_get', 'providers');
            const savedActive = await window.electronAPI.invoke('store_get', 'activeProviderId');
            const savedResume = await window.electronAPI.invoke('store_get', 'resumeText');
            const savedOpacity = await window.electronAPI.invoke('store_get', 'opacity');
            const savedFontSize = await window.electronAPI.invoke('store_get', 'fontSize');
            const savedFontFamily = await window.electronAPI.invoke('store_get', 'fontFamily');
            const savedJD = await window.electronAPI.invoke('store_get', 'jobDescription');
            const savedCompany = await window.electronAPI.invoke('store_get', 'companyDetails');
            const savedSttEngine = await window.electronAPI.invoke('store_get', 'sttEngine');

            set((state) => ({
                providers: savedProviders || state.providers,
                activeProviderId: savedActive || state.activeProviderId,
                resumeText: savedResume !== undefined ? savedResume : state.resumeText,
                opacity: savedOpacity !== undefined ? savedOpacity : state.opacity,
                fontSize: savedFontSize !== undefined ? savedFontSize : state.fontSize,
                fontFamily: savedFontFamily || state.fontFamily,
                jobDescription: savedJD !== undefined ? savedJD : state.jobDescription,
                companyDetails: savedCompany !== undefined ? savedCompany : state.companyDetails,
                sttEngine: savedSttEngine || state.sttEngine,
            }));
        } catch {
            set({ error: 'Failed to load saved settings. Using defaults.' });
        }
    },
    addProvider: async (provider) => {
        const newProviders = [...get().providers, provider];
        set({ providers: newProviders });
        await window.electronAPI.invoke('store_set', { key: 'providers', value: newProviders });
    },
    updateProvider: async (id, updates) => {
        const newProviders = get().providers.map(p => p.id === id ? { ...p, ...updates } : p);
        set({ providers: newProviders });
        await window.electronAPI.invoke('store_set', { key: 'providers', value: newProviders });
    },
    deleteProvider: async (id) => {
        const newProviders = get().providers.filter(p => p.id !== id);
        set({ providers: newProviders });
        await window.electronAPI.invoke('store_set', { key: 'providers', value: newProviders });
    },
    setActiveProvider: async (id) => {
        set({ activeProviderId: id });
        await window.electronAPI.invoke('store_set', { key: 'activeProviderId', value: id });
    },
    setResumeText: async (text) => {
        set({ resumeText: text });
        await window.electronAPI.invoke('store_set', { key: 'resumeText', value: text });
    },
    setResumeModeActive: (active) => {
        set({ isResumeModeActive: active });
    },
    setOpacity: async (opacity) => {
        set({ opacity });
        await window.electronAPI.invoke('store_set', { key: 'opacity', value: opacity });
    },
    setFontSize: async (size) => {
        set({ fontSize: size });
        await window.electronAPI.invoke('store_set', { key: 'fontSize', value: size });
    },
    setFontFamily: async (family) => {
        set({ fontFamily: family });
        await window.electronAPI.invoke('store_set', { key: 'fontFamily', value: family });
    },
    setJobDescription: async (text) => {
        set({ jobDescription: text });
        await window.electronAPI.invoke('store_set', { key: 'jobDescription', value: text });
    },
    setCompanyDetails: async (text) => {
        set({ companyDetails: text });
        await window.electronAPI.invoke('store_set', { key: 'companyDetails', value: text });
    },
    setSttEngine: async (engine) => {
        set({ sttEngine: engine });
        await window.electronAPI.invoke('store_set', { key: 'sttEngine', value: engine });
    },
    reset: () => set(initialState),
}));
