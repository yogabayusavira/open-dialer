import type { Device } from "@twilio/voice-sdk";

// Request access only when placing or answering a call, not while registering for incoming calls.
export async function preparePhoneAudio(getPhone: () => Promise<Device>, mic: string | null) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  try {
    const phone = await getPhone();
    const audio = phone.audio;
    if (!audio) throw new Error("Audio controls unavailable.");
    if (!mic || mic === "default") {
      if (audio.inputDevice) await audio.unsetInputDevice();
    } else {
      // Twilio refreshes its device list asynchronously after permission is granted.
      if (!audio.availableInputDevices.has(mic)) await new Promise<void>((resolve) => {
        const done = () => { clearTimeout(timer); audio.off("deviceChange", changed); resolve(); };
        const changed = () => { if (audio.availableInputDevices.has(mic)) done(); };
        const timer = setTimeout(done, 2000);
        audio.on("deviceChange", changed);
        changed();
      });
      try { await audio.setInputDevice(mic); }
      catch { throw new Error("Could not use your selected microphone. Reconnect it or choose another in Settings → Audio."); }
    }
    return phone;
  } finally {
    stream.getTracks().forEach((track) => track.stop());
  }
}
