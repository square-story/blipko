import { IMediaService } from "../interfaces/IMediaService";
import { SarvamTranscriptionService } from "../../data/ai/SarvamTranscriptionService";

export class ProcessVoiceMessageUseCase {
  constructor(
    private readonly mediaService: IMediaService,
    private readonly transcriptionService: SarvamTranscriptionService,
  ) {}

  // Whether voice transcription is configured (Sarvam key present).
  get enabled(): boolean {
    return this.transcriptionService.enabled;
  }

  async transcribe(audioFileId: string): Promise<string> {
    const { buffer, mimeType } =
      await this.mediaService.downloadByFileId(audioFileId);
    const fileName = `audio.${this.getFileExtension(mimeType)}`;
    const transcription = await this.transcriptionService.transcribe(
      buffer,
      fileName,
      mimeType,
    );
    return transcription.text;
  }

  private getFileExtension(mimeType: string): string {
    const extensions: Record<string, string> = {
      "audio/ogg": "ogg",
      "audio/opus": "opus",
      "audio/mpeg": "mp3",
      "audio/mp4": "m4a",
      "audio/wav": "wav",
      "audio/webm": "webm",
    };
    return extensions[mimeType] ?? "ogg";
  }
}
