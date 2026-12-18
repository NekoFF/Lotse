import { useEffect, useRef, useState } from "react";

type InstallPrompt = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: string }> };

export function Installieren() {
  const [offen, setOffen] = useState(() => new URLSearchParams(location.search).has("install"));
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (offen) dialog.current?.showModal(); }, [offen]);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [bereit, setBereit] = useState(false);
  useEffect(() => {
    const aufheben = (event: Event) => { if (offen) { event.preventDefault(); setPrompt(event as InstallPrompt); } };
    const installiert = () => { setBereit(true); setPrompt(null); };
    addEventListener("beforeinstallprompt", aufheben);
    addEventListener("appinstalled", installiert);
    return () => {
      removeEventListener("beforeinstallprompt", aufheben);
      removeEventListener("appinstalled", installiert);
    };
  }, [offen]);
  if (!offen) return null;
  return <dialog ref={dialog} className="install-karte" aria-labelledby="install-titel" onClose={() => setOffen(false)}>
      <h2 id="install-titel">Lotse installieren</h2>
      {bereit ? <p>Lotse ist installiert.</p> : <>
        <p><b>iPhone:</b> In Safari „Teilen“ und „Zum Home-Bildschirm“ wählen.</p>
        <p><b>Android und Computer:</b> Im Browsermenü „App installieren“ oder „Zum Startbildschirm hinzufügen“ wählen, falls angeboten.</p>
        {!window.isSecureContext && <p>Dieser Netzwerklink dient der Browser-Vorführung. Für die Installation ist ein HTTPS-Link nötig.</p>}
        {prompt && <button className="btn primaer" type="button" onClick={async () => {
          try { await prompt.prompt(); setBereit((await prompt.userChoice).outcome === "accepted"); }
          catch { /* Die manuelle Anleitung bleibt sichtbar. */ }
          finally { setPrompt(null); }
        }}>Installieren</button>}
      </>}
      <button className="btn zweit" type="button" autoFocus onClick={() => dialog.current?.close()}>Zur App</button>
  </dialog>;
}
