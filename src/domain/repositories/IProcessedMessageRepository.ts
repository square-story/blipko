import { TxClient } from "./UnitOfWork";

export interface IProcessedMessageRepository<Messages> {
  isProcessed(key: string): Promise<boolean>;
  processOnce<T>(
    key: string,
    telegramId: string,
    expectedUserId: string | undefined,
    apply: (tx: TxClient, replies: Messages) => Promise<T>,
  ): Promise<T | undefined>;
  deliverPending(key: string, service: Messages): Promise<void>;
}
