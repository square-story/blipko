import { randomUUID } from "node:crypto";
import {
  IMessagingPlatform,
  InlineButtonRows,
  SendInteractiveOptions,
  SendMessagePayload,
} from "../../application/interfaces/IMessagingPlatform";

export type TelegramReply = {
  to: string;
  body: string;
  rows?: InlineButtonRows;
  opts?: SendInteractiveOptions;
  editId?: string;
  reference?: string;
};

// Processors can still attach a confirmation to a row before Telegram assigns
// a message ID. The dispatcher replaces the temporary reference after sending.
export class TelegramReplyQueue implements IMessagingPlatform {
  readonly replies: TelegramReply[] = [];

  async sendMessage(payload: SendMessagePayload) {
    this.replies.push(payload);
    return "";
  }

  async sendInteractiveMessage(
    to: string,
    body: string,
    rows: InlineButtonRows,
    opts?: SendInteractiveOptions,
  ) {
    const reference = "pending:" + randomUUID();
    this.replies.push({ to, body, rows, reference, ...(opts && { opts }) });
    return reference;
  }

  async editInteractiveMessage(
    to: string,
    editId: string,
    body: string,
    rows: InlineButtonRows,
  ) {
    this.replies.push({ to, editId, body, rows });
  }

  // Typing and callback acknowledgements are handled by the webhook itself.
  async sendTypingIndicator() {}
}
