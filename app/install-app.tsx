'use client';
import { T, useLanguage } from './language-provider';
import { Download, Share2, Smartphone, X } from 'lucide-react';
import { useEffect, useState } from 'react';
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
export default function InstallAppButton({ compact = false }: { compact?: boolean }) {
  const { t } = useLanguage();
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const isIos = typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);
  useEffect(() => { const capture = (event: Event) => { event.preventDefault(); setPrompt(event as InstallPromptEvent); }; window.addEventListener('beforeinstallprompt', capture); return () => window.removeEventListener('beforeinstallprompt', capture); }, []);
  async function install() { if (!prompt) { setShowHelp(true); return; } await prompt.prompt(); await prompt.userChoice; setPrompt(null); }
  return <><button className={compact ? 'home-install-compact' : 'button home-install-button'} onClick={install}><Download size={compact ? 15 : 19}/> {t(compact ? 'Install app' : 'Install MSA app')}</button>{showHelp && <div className="modal-backdrop" role="presentation" onClick={() => setShowHelp(false)}><section className="install-modal" role="dialog" aria-modal="true" aria-labelledby="home-install-title" onClick={(event) => event.stopPropagation()}><button className="modal-close" aria-label="Close install instructions" onClick={() => setShowHelp(false)}><X/></button><div className="install-app-icon"><Smartphone/></div><p className="eyebrow"><span/> <T>{"Install MSA"}</T> </p><h2 id="home-install-title"> <T>{"ADD IT TO YOUR HOME SCREEN."}</T> </h2>{isIos ? <ol><li> <T>{"Tap the"}</T> <b> <T>{"Share"}</T> </b> <T>{"button"}</T> <Share2 size={17}/>.</li><li> <T>{"Choose"}</T> <b> <T>{"Add to Home Screen"}</T> </b>.</li><li> <T>{"Tap"}</T> <b> <T>{"Add"}</T> </b>.</li></ol> : <ol><li> <T>{"Open your browser menu."}</T> </li><li> <T>{"Choose"}</T> <b> <T>{"Install app"}</T> </b> <T>{"or"}</T> <b> <T>{"Add to Home screen"}</T> </b>.</li><li> <T>{"Confirm"}</T> <b> <T>{"Install"}</T> </b>.</li></ol>}</section></div>}</>;
}
