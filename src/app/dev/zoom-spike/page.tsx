/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";
import { useEffect, useRef, useState } from "react";
export default function ZoomSpike() {
  const mount = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState("Ready to test");
  const [client, setClient] = useState<any>();
  const [stream, setStream] = useState<any>();
  async function join() {
    setStatus("Joining…");
    try {
      const ZoomVideo = (await import("@zoom/videosdk")).default;
      const c = ZoomVideo.createClient();
      await c.init("en-US", "Global", { patchJsMedia: true });
      const r = await fetch("/api/zoom-token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          sessionName: "mosaic-spike",
          role: 1,
          userIdentity: `tester-${Date.now()}`,
        }),
      });
      const { token } = await r.json();
      if (!r.ok) throw new Error("Credentials missing");
      await c.join("mosaic-spike", token, `Tester ${Math.floor(Math.random() * 99)}`);
      const s = c.getMediaStream();
      setClient(c);
      setStream(s);
      setStatus("Joined. Open this route in a second browser to test concurrent shares.");
      c.on("peer-share-state-change", async ({ action, userId }: any) => {
        if (action === "Start" && mount.current) {
          const el = await s.attachShareView(userId);
          mount.current.appendChild(el as Node);
        }
        if (action === "Stop") await s.detachShareView(userId);
      });
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Join failed");
    }
  }
  async function share() {
    if (!stream) return;
    try {
      await stream.setSharePrivilege((await import("@zoom/videosdk")).SharePrivilege.MultipleShare);
      await stream.startShareScreen(undefined, { simultaneousShareView: true });
      setStatus("Sharing live");
    } catch {
      setStatus("Screen-share permission denied or unsupported");
    }
  }
  useEffect(
    () => () => {
      client?.leave();
    },
    [client],
  );
  return (
    <main
      style={{
        padding: 40,
        fontFamily: "sans-serif",
        background: "#090b12",
        color: "white",
        minHeight: "100vh",
      }}
    >
      <h1>Zoom multi-share spike</h1>
      <p>{status}</p>
      <button onClick={join}>Join test session</button>{" "}
      <button onClick={share} disabled={!stream}>
        Share screen
      </button>
      <div
        ref={mount}
        className="zoom-mount"
        style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginTop: 30 }}
      />
    </main>
  );
}
