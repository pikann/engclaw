import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import {
  eventChannels,
  IPC,
  invokeChannels,
  type EngclawApi,
  type EventChannel,
  type EventPayload,
  type InvokeChannel,
  type InvokeRequest,
  type InvokeResponse,
} from '@engclaw/ipc-contract'

/** Validates the request against the contract before it leaves the renderer's reach. */
async function invoke<C extends InvokeChannel>(
  channel: C,
  req?: InvokeRequest<C>,
): Promise<InvokeResponse<C>> {
  const payload = invokeChannels[channel].request.parse(req) as unknown
  const res: unknown = await ipcRenderer.invoke(channel, payload)
  return invokeChannels[channel].response.parse(res) as InvokeResponse<C>
}

function subscribe<C extends EventChannel>(
  channel: C,
  cb: (payload: EventPayload<C>) => void,
): () => void {
  const listener = (_e: IpcRendererEvent, raw: unknown): void =>
    cb(eventChannels[channel].parse(raw) as EventPayload<C>)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

// Only these typed methods cross the context bridge; ipcRenderer itself is never exposed.
const api: EngclawApi = {
  ping: (req) => invoke(IPC.ping, req),
  settings: {
    getLanguage: () => invoke(IPC.settingsGetLanguage),
    setLanguage: (req) => invoke(IPC.settingsSetLanguage, req),
    onLanguageChanged: (cb) => subscribe(IPC.settingsLanguageChanged, cb),
    onOpenLanguagePicker: (cb) => subscribe(IPC.settingsOpenLanguagePicker, () => cb()),
  },
  history: {
    save: (req) => invoke(IPC.historySave, req),
    list: (req) => invoke(IPC.historyList, req),
    audio: (req) => invoke(IPC.historyAudio, req),
    delete: (req) => invoke(IPC.historyDelete, req),
    export: () => invoke(IPC.historyExport),
    import: () => invoke(IPC.historyImport),
  },
  app: {
    getSettings: () => invoke(IPC.appGetSettings),
    updateSettings: (req) => invoke(IPC.appUpdateSettings, req),
    deleteAllData: () => invoke(IPC.appDeleteAllData),
    openMicSettings: () => invoke(IPC.appOpenMicSettings),
    openExternal: (req) => invoke(IPC.appOpenExternal, req),
    getEnvironment: () => invoke(IPC.appGetEnvironment),
  },
  models: {
    list: () => invoke(IPC.modelsList),
    download: (req) => invoke(IPC.modelsDownload, req),
    cancel: (req) => invoke(IPC.modelsCancel, req),
    remove: (req) => invoke(IPC.modelsRemove, req),
    discard: (req) => invoke(IPC.modelsDiscard, req),
    removeOld: (req) => invoke(IPC.modelsRemoveOld, req),
    unused: () => invoke(IPC.modelsUnused),
    removeUnused: () => invoke(IPC.modelsRemoveUnused),
    getDir: () => invoke(IPC.modelsGetDir),
    chooseDir: () => invoke(IPC.modelsChooseDir),
    diskInfo: () => invoke(IPC.modelsDiskInfo),
    openFolder: () => invoke(IPC.modelsOpenFolder),
    onProgress: (cb) => subscribe(IPC.modelsProgress, cb),
  },
  youtube: {
    meta: (req) => invoke(IPC.youtubeMeta, req),
    transcript: (req) => invoke(IPC.youtubeTranscript, req),
    saveGeneratedTranscript: (req) => invoke(IPC.youtubeSaveGeneratedTranscript, req),
    audioRange: (req) => invoke(IPC.youtubeAudioRange, req),
    recent: () => invoke(IPC.youtubeRecent),
    getSettings: (req) => invoke(IPC.youtubeGetSettings, req),
    saveSettings: (req) => invoke(IPC.youtubeSaveSettings, req),
    ipa: (req) => invoke(IPC.youtubeIpa, req),
    prosody: (req) => invoke(IPC.youtubeProsody, req),
  },
  player: {
    load: (req) => invoke(IPC.playerLoad, req),
    setBounds: (req) => invoke(IPC.playerBounds, req),
    command: (req) => invoke(IPC.playerCommand, req),
    close: () => invoke(IPC.playerClose),
    onEvent: (cb) => subscribe(IPC.playerEvent, cb),
  },
  contours: {
    has: (req) => invoke(IPC.contoursHas, req),
  },
  translate: {
    run: (req) => invoke(IPC.translateRun, req),
    cancel: (requestId) => invoke(IPC.translateCancel, { requestId }),
    history: () => invoke(IPC.translateHistory),
    deleteHistory: (id) => invoke(IPC.translateHistoryDelete, { id }),
    clearHistory: () => invoke(IPC.translateHistoryClear),
    analyze: (req) => invoke(IPC.analyzeRun, req),
    cancelAnalyze: (requestId) => invoke(IPC.analyzeCancel, { requestId }),
    takeHandoff: () => invoke(IPC.translateTakeHandoff),
  },
  quick: {
    state: () => invoke(IPC.quickAccessGet),
    update: (patch) => invoke(IPC.quickAccessUpdate, patch),
    onChanged: (cb) => subscribe(IPC.quickAccessChanged, cb),
    open: () => invoke(IPC.quickWindowOpen),
    hide: () => invoke(IPC.quickWindowHide),
    pin: (pinned) => invoke(IPC.quickWindowPin, { pinned }),
    openMain: (route, show) => invoke(IPC.quickWindowOpenMain, show ? { route, show } : { route }),
    floating: (action) => invoke(IPC.floatingAction, { action }),
    onNavigate: (cb) => subscribe(IPC.appNavigate, cb),
  },
  llm: {
    translateSentence: (req) => invoke(IPC.llmTranslateSentence, req),
    status: () => invoke(IPC.llmStatus),
    save: (req) => invoke(IPC.llmSave, req),
    test: (req) => invoke(IPC.llmTest, req),
    remove: () => invoke(IPC.llmRemove),
  },
  agent: {
    send: (req) => invoke(IPC.agentSend, req),
    cancel: (req) => invoke(IPC.agentCancel, req),
    messages: (req) => invoke(IPC.agentMessages, req),
    findings: (req) => invoke(IPC.agentFindings, req),
    grammar: (req) => invoke(IPC.agentGrammar, req),
    grammarCancel: (requestId) => invoke(IPC.agentGrammarCancel, { requestId }),
    similarWords: (req) => invoke(IPC.agentSimilarWords, req),
    list: () => invoke(IPC.agentList),
    onEvent: (cb) => subscribe(IPC.agentEvent, cb),
  },
  game: {
    chapter: (req) => invoke(IPC.gameChapter, req),
    map: () => invoke(IPC.gameMap),
    world: (req) => invoke(IPC.gameWorld, req),
    record: (req) => invoke(IPC.gameRecord, req),
  },
  sounds: {
    progress: () => invoke(IPC.soundsProgress),
    record: (req) => invoke(IPC.soundsRecord, req),
  },
  dictionary: {
    search: (req) => invoke(IPC.dictionarySearch, req),
    word: (req) => invoke(IPC.dictionaryWord, req),
    root: (req) => invoke(IPC.dictionaryRoot, req),
    roots: (req) => invoke(IPC.dictionaryRoots, req),
    image: (req) => invoke(IPC.dictionaryImage, req),
    list: (req) => invoke(IPC.dictionaryList, req),
    configure: (req) => invoke(IPC.dictionaryConfigure, req),
    remove: (req) => invoke(IPC.dictionaryRemove, req),
    lookup: (req) => invoke(IPC.dictionaryLookup, req),
    examples: (req) => invoke(IPC.dictionaryExamples, req),
    cancelExamples: (requestId) => invoke(IPC.dictionaryExamplesCancel, { requestId }),
    resource: (req) => invoke(IPC.dictionaryResource, req),
    packs: (req) => invoke(IPC.dictionaryPacks, req),
    downloadPack: (req) => invoke(IPC.dictionaryPackDownload, req),
    cancelPack: (req) => invoke(IPC.dictionaryPackCancel, req),
    onPackProgress: (cb) => subscribe(IPC.dictionaryPackProgress, cb),
    importPick: (req) => invoke(IPC.dictionaryImportPick, req),
    importFiles: (req, files) =>
      invoke(IPC.dictionaryImportDrop, {
        ...req,
        paths: files.map((file) => webUtils.getPathForFile(file)).filter(Boolean),
      }),
    importStart: (req) => invoke(IPC.dictionaryImportStart, req),
    importCancel: (req) => invoke(IPC.dictionaryImportCancel, req),
    onImportProgress: (cb) => subscribe(IPC.dictionaryImportProgress, cb),
  },
  deck: {
    add: (req) => invoke(IPC.deckAdd, req),
    remove: (req) => invoke(IPC.deckRemove, req),
    has: (req) => invoke(IPC.deckHas, req),
    next: (req) => invoke(IPC.deckNext, req),
    review: (req) => invoke(IPC.deckReview, req),
    stats: (req) => invoke(IPC.deckStats, req),
    quiz: (req) => invoke(IPC.deckQuiz, req),
    quizAnswer: (req) => invoke(IPC.deckQuizAnswer, req),
    export: () => invoke(IPC.deckExport),
    import: () => invoke(IPC.deckImport),
    sets: () => invoke(IPC.deckSets),
    createSet: (req) => invoke(IPC.deckSetCreate, req),
    updateSet: (req) => invoke(IPC.deckSetUpdate, req),
    setOrphans: (req) => invoke(IPC.deckSetOrphans, req),
    deleteSet: (req) => invoke(IPC.deckSetDelete, req),
    cards: (req) => invoke(IPC.deckCards, req),
    moveCards: (req) => invoke(IPC.deckCardsMove, req),
    copyCards: (req) => invoke(IPC.deckCardsCopy, req),
    removeCard: (req) => invoke(IPC.deckCardRemove, req),
    addCard: (req) => invoke(IPC.deckCardAdd, req),
    updateCard: (req) => invoke(IPC.deckCardUpdate, req),
    findCard: (req) => invoke(IPC.deckCardFind, req),
    generateExamples: (req) => invoke(IPC.deckExamples, req),
    cancelExamples: (requestId) => invoke(IPC.deckExamplesCancel, { requestId }),
    generateSet: (req) => invoke(IPC.deckSetGenerate, req),
    cancelGenerateSet: (requestId) => invoke(IPC.deckSetGenerateCancel, { requestId }),
    createSetFromItems: (req) => invoke(IPC.deckSetFromItems, req),
    exportSet: (req) => invoke(IPC.deckSetExport, req),
    openImport: () => invoke(IPC.deckSetImportOpen),
    saveImport: (req) => invoke(IPC.deckSetImportSave, req),
    gameProgress: (req) => invoke(IPC.deckGameProgress, req),
    recordGame: (req) => invoke(IPC.deckGameRecord, req),
  },
  transcript: {
    export: (req) => invoke(IPC.transcriptExport, req),
  },
  tts: {
    speak: (req) => invoke(IPC.ttsSpeak, req),
  },
  inference: {
    analyze: (req) => invoke(IPC.inferenceAnalyze, req),
    transcribe: (req) => invoke(IPC.inferenceTranscribe, req),
    intonation: (req) => invoke(IPC.inferenceIntonation, req),
    phonemize: (req) => invoke(IPC.inferencePhonemize, req),
    languages: () => invoke(IPC.inferenceLanguages),
    cancel: (req) => invoke(IPC.inferenceCancel, req),
    vad: (req) => invoke(IPC.inferenceVad, req),
    onProgress: (cb) => subscribe(IPC.inferenceProgress, cb),
  },
}

contextBridge.exposeInMainWorld('engclaw', api)
