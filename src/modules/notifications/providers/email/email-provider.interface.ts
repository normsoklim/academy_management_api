export interface EmailProvider {
  sendEmail(payload: {
    to: string;
    subject: string;
    html: string;
    text?: string;
  }): Promise<{
    messageId?: string;
    accepted: boolean;
  }>;
}
