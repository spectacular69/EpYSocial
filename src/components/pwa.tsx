import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { getPushConfig, savePushSubscription } from "@/lib/social/server";

function keyBytes(value: string) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const pad = padded + "=".repeat((4 - (padded.length % 4)) % 4);
  const raw = atob(pad);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

async function subscribe(publicKey: string) {
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(publicKey),
    });
  }
  const json = subscription.toJSON();
  await savePushSubscription({
    data: { endpoint: json.endpoint, keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth } },
  });
}

export function PwaUpdates() {
  const config = useQuery({ queryKey: ["push-config"], queryFn: () => getPushConfig() });
  const [offer, setOffer] = useState(false);

  useEffect(() => {
    if (!config.data?.enabled || !config.data.publicKey) return;
    if (typeof Notification === "undefined" || !("serviceWorker" in navigator)) return;
    if (Notification.permission === "granted") {
      void subscribe(config.data.publicKey).catch(() => undefined);
      return;
    }
    if (Notification.permission !== "default") return;
    if (localStorage.getItem("epy-push-asked") === "1") return;
    setOffer(true);
  }, [config.data?.enabled, config.data?.publicKey]);

  async function enable() {
    localStorage.setItem("epy-push-asked", "1");
    setOffer(false);
    if (!config.data?.publicKey || typeof Notification === "undefined") return;
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return;
    await subscribe(config.data.publicKey);
  }

  if (!offer) return null;
  return (
    <div className="mx-auto flex max-w-xl items-center gap-3 px-4 pt-3">
      <p className="min-w-0 flex-1 text-sm">Phone notices can arrive even when £pY Social is closed.</p>
      <button type="button" className="btn btn-primary shrink-0" onClick={() => void enable()}>Allow</button>
      <button type="button" className="btn btn-ghost shrink-0" onClick={() => { localStorage.setItem("epy-push-asked", "1"); setOffer(false); }}>Not now</button>
    </div>
  );
}
