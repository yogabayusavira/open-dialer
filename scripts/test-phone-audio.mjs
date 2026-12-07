import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { preparePhoneAudio } from "../src/phone-audio.ts";

let stopped = 0, requested = 0;
Object.defineProperty(globalThis, "navigator", { configurable: true, value: { mediaDevices: { getUserMedia: async () => { requested++; return { getTracks: () => [{ stop: () => stopped++ }] }; } } } });
const audio = new EventEmitter();
audio.availableInputDevices = new Map();
audio.inputDevice = null;
audio.setInputDevice = async (id) => { assert.equal(id, "saved-mic"); assert.ok(audio.availableInputDevices.has(id)); };
audio.unsetInputDevice = async () => { audio.inputDevice = null; };
const phone = { audio };
const getPhone = async () => phone;

assert.equal(await preparePhoneAudio(getPhone, null), phone);
audio.inputDevice = { deviceId: "old" };
await preparePhoneAudio(getPhone, "default");
assert.equal(audio.inputDevice, null);
setTimeout(() => { audio.availableInputDevices.set("saved-mic", {}); audio.emit("deviceChange"); }, 10);
await preparePhoneAudio(getPhone, "saved-mic");
audio.setInputDevice = async () => { throw new Error("device missing"); };
await assert.rejects(preparePhoneAudio(getPhone, "saved-mic"), /selected microphone/);
assert.equal(requested, 4);
assert.equal(stopped, 4);
assert.equal(audio.listenerCount("deviceChange"), 0);
navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("Denied", "NotAllowedError"); };
await assert.rejects(preparePhoneAudio(getPhone, null), { name: "NotAllowedError" });
console.log("PASS microphone permission and saved device preparation");
