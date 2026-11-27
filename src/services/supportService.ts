export interface SupportTicketRecord {
  id?: number;
  ticket_number: string;
  user_code: string;
  sender_nickname?: string;
  message_text: string;
  status: 'sent' | 'answered';
  admin_reply?: string;
  admin_code?: string;
  created_at: string;
  answered_at?: string;
  decrypted_message_text?: string;
}

export type SupportTicketsListener = (tickets: SupportTicketRecord[]) => void;

export const SUPPORT_AVATAR_URL = '';

class SupportService {
  public readonly BOT_ID = 'system_support';
  public isAdmin = false;
  public activeTicketNumber: string | null = null;

  public subscribeToTickets(listener: SupportTicketsListener): () => void {
    listener([]);
    return () => {};
  }

  public getCachedTickets(): SupportTicketRecord[] {
    return [];
  }

  public restoreSupportChat(): void {}

  public init(_t: any, _userCode?: string): void {}

  public initSupportChat(_t?: any, _userCode?: string): void {}

  public async checkAdminStatus(): Promise<void> {}

  public async fetchAdminTickets(): Promise<SupportTicketRecord[]> {
    return [];
  }

  public async closeTicket(_ticketNumber: string): Promise<boolean> {
    return false;
  }

  public async handleUserMessage(_text: string, _t: any, _mediaUrl?: string, _mediaType?: string): Promise<void> {}

  public startSync(_intervalMs?: number): void {}

  public async checkAdminReplies(): Promise<void> {}
}

export const supportService = new SupportService();
