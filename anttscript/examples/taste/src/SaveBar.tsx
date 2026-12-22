const button = { font: "inherit", fontSize: 16, padding: "8px 16px", border: 0, background: "none", color: "#12162a" };

export function SaveBar({ note, onSave, onDiscard }: { note: string; onSave(): void; onDiscard(): void }) {
  return (
    <section aria-label="Unsaved changes" style={{ display: "flex", alignItems: "center", gap: 12, padding: 16 }}>
      <p data-part="note" style={{ margin: 0, fontSize: 16 }}>{note}</p>
      <button type="button" data-part="discard" style={button} onClick={onDiscard}>Discard</button>
      <button type="button" data-part="save" data-variant="primary" style={{ ...button, background: "#1f3fd6", color: "#ffffff" }} onClick={onSave}>Save</button>
    </section>
  );
}
