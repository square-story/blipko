import { afterEach, describe, expect, it, vi } from "vitest";
import { ProcessVoiceMessageUseCase } from "../../application/use-cases/ProcessVoiceMessage";
import { SarvamTranscriptionService } from "./SarvamTranscriptionService";

vi.mock("../../config/env", () => ({ env: { SARVAM_API_KEY: "" } }));

describe("Sarvam voice translation", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps voice disabled without an API key", () => {
    expect(new SarvamTranscriptionService().enabled).toBe(false);
  });

  it("sends Telegram audio to Saaras v4 in English translation mode", async () => {
    const buffer = Buffer.from("OggS");
    const media = {
      downloadByFileId: async () => ({ buffer, mimeType: "audio/ogg" }),
    };
    const request = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        transcript: "Tea for 30 rupees",
        language_code: "hi-IN",
      }),
    );
    vi.stubGlobal("fetch", request);
    const voice = new ProcessVoiceMessageUseCase(
      media,
      new SarvamTranscriptionService("test-key"),
    );

    await expect(voice.transcribe("telegram-id")).resolves.toBe(
      "Tea for 30 rupees",
    );
    expect(request).toHaveBeenCalledOnce();
    const [url, options] = request.mock.calls[0]!;
    expect(String(url)).toBe("https://api.sarvam.ai/speech-to-text");
    expect(options?.method).toBe("POST");
    const form = options?.body as FormData;
    expect(form.get("model")).toBe("saaras:v4");
    expect(form.get("mode")).toBe("translate");
    const audio = form.get("file") as File;
    expect(audio.name).toBe("audio.ogg");
    expect(audio.type).toBe("audio/ogg");
    expect(Buffer.from(await audio.arrayBuffer())).toEqual(buffer);
  });
});
