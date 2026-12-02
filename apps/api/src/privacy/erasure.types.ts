/** Ids and counts only. Safe to show the requester and to keep after the account is gone. */
export type ErasureReceipt = {
  requestId: string;
  subjectUserId: string;
  workspaceId: string;
  completedAt: string;
  subjectAlreadyAbsent: boolean;
  counts: {
    usersDeleted: number;
    refreshTokensDeleted: number;
    identitiesDeleted: number;
    askHistoryDeleted: number;
    documentsDeleted: number;
    documentsReassigned: number;
    chunksDeleted: number;
    embeddingsDeleted: number;
  };
  workspace: {
    deleted: boolean;
    renamed: boolean;
  };
  deletedDocumentIds: string[];
  reassignedDocumentIds: string[];
  reassignedToUserId: string | null;
};

export type ErasureStatusLabel = 'requested' | 'running' | 'completed' | 'failed';

export type ErasureRequestView = {
  id: string;
  status: ErasureStatusLabel;
  subjectUserId: string;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  errorMessage: string | null;
  receipt: ErasureReceipt | null;
};
