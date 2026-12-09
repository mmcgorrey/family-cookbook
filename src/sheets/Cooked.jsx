import { useEffect, useRef, useState } from "react";
import { Icon } from "../icons";
import { Sheet } from "../ui";

const VERDICTS = ["Make again", "Tweak it", "Not for us"];
const Recognition = typeof window !== "undefined" ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;

/**
 * "How did it go?" Shown after tapping Cooked it. Save or Skip logs the cook;
 * closing the sheet with the X cancels, so a stray tap does not count as a cook.
 */
export default function Cooked({ recipe, onSave, onClose }) {
  const [verdict, setVerdict] = useState("");
  const [note, setNote] = useState("");
  const [listening, setListening] = useState(false);
  const [micError, setMicError] = useState("");
  const recognition = useRef(null);
  const noteRef = useRef(null);
  const baseNote = useRef("");

  useEffect(() => () => { try { recognition.current?.abort(); } catch { /* already stopped */ } }, []);

  const startDictation = () => {
    setMicError("");
    if (!Recognition) {
      // No in-page speech support (e.g. Chrome on iPhone): the keyboard's own mic does the same job.
      noteRef.current?.focus();
      setMicError("Tap the microphone on your keyboard to dictate.");
      return;
    }
    if (listening) { recognition.current?.stop(); return; }
    try {
      const r = new Recognition();
      r.lang = "en-US";
      r.continuous = true;
      r.interimResults = true;
      baseNote.current = note ? `${note.trim()} ` : "";
      r.onresult = (e) => {
        let text = "";
        for (let i = 0; i < e.results.length; i += 1) text += e.results[i][0].transcript;
        setNote(baseNote.current + text.trim());
      };
      r.onerror = (e) => {
        setListening(false);
        setMicError(e.error === "not-allowed" ? "Microphone access is off for this site. You can type the note instead." : "Dictation stopped. Tap the mic to try again, or type the note.");
      };
      r.onend = () => setListening(false);
      recognition.current = r;
      r.start();
      setListening(true);
    } catch {
      noteRef.current?.focus();
      setMicError("Tap the microphone on your keyboard to dictate.");
    }
  };

  const save = () => {
    try { recognition.current?.stop(); } catch { /* already stopped */ }
    onSave({ verdict, note: note.trim() });
  };

  return (
    <Sheet title="How did it go?" subtitle={recipe.title} onClose={onClose} footer={
      <>
        <button type="button" className="btn" onClick={() => onSave({ verdict: "", note: "" })}>Skip</button>
        <button type="button" className="btn primary" disabled={!verdict && !note.trim()} onClick={save}>Save</button>
      </>
    }>
      <div className="mic-wrap">
        <button type="button" className={"mic" + (listening ? " live" : "")} aria-pressed={listening}
          aria-label={listening ? "Stop dictating" : "Dictate a note"} onClick={startDictation}>
          <Icon name="mic" size={40} stroke={1.8} />
        </button>
        <p style={{ fontSize: 15, fontWeight: 500, marginTop: 6 }}>{listening ? "Listening. Tap to stop." : "Tap and just talk"}</p>
        <p className="muted" style={{ fontSize: 13, textAlign: "center" }}>{micError || "Your words are saved as a note on this recipe"}</p>
      </div>

      <div className="verdicts" role="group" aria-label="Quick answer">
        {VERDICTS.map((v) => (
          <button key={v} type="button" aria-pressed={verdict === v} className={verdict === v ? "on" : ""} onClick={() => setVerdict(verdict === v ? "" : v)}>{v}</button>
        ))}
      </div>

      <label className="field">
        <textarea ref={noteRef} aria-label="Note" style={{ minHeight: 84 }} value={note} onChange={(e) => setNote(e.target.value)}
          placeholder="Or type a note. What worked, what to change next time." />
      </label>
    </Sheet>
  );
}
