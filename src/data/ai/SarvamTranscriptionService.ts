import { SarvamAIClient } from "sarvamai";
import { env } from "../../config/env";

export interface TranscriptionResult {
  text: string;
  language?: string;
  duration?: number;
}

export class SarvamTranscriptionService {
  private readonly client: SarvamAIClient;
  readonly enabled: boolean;

  constructor(apiKey: string = env.SARVAM_API_KEY) {
    const apiSubscriptionKey = apiKey.trim();
    this.enabled = apiSubscriptionKey.length > 0;
    this.client = new SarvamAIClient({ apiSubscriptionKey });
  }

  async transcribe(
    audioBuffer: Buffer,
    fileName = "audio.ogg",
    contentType = "application/octet-stream",
  ): Promise<TranscriptionResult> {
    try {
      // Keep the English output expected by the expense parser.
      const response = await this.client.speechToText.transcribe({
        file: { data: audioBuffer, filename: fileName, contentType },
        model: "saaras:v4",
        mode: "translate",
      });
      return { text: response.transcript };
    } catch (error) {
      throw new Error(
        `Failed to transcribe audio: ${error instanceof Error ? error.message : "Unknown error"}`,
      );
    }
  }
}
