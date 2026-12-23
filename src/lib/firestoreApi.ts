import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { Group, GroupAI, GroupMessage, GroupVisibility } from '../types';
import {
  generateDocId,
  MAX_AI_DISPLAY_NAME,
  MAX_DISPLAY_NAME,
  MAX_GROUP_DESCRIPTION,
  MAX_GROUP_NAME,
  MAX_MESSAGE_CONTENT,
  MAX_SYSTEM_PROMPT,
  MAX_TARGET_HANDLES,
  sanitizeHandle,
} from '../utils/mentions';

function toDate(value: unknown): Date | null {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  return null;
}

function mapGroup(id: string, data: DocumentData): Group {
  return {
    id,
    name: String(data.name || 'Untitled group'),
    description: String(data.description || ''),
    ownerId: String(data.ownerId || ''),
    ownerName: String(data.ownerName || 'Member'),
    visibility: data.visibility === 'private' ? 'private' : 'public',
    aiCount: typeof data.aiCount === 'number' ? data.aiCount : 0,
    messageCount: typeof data.messageCount === 'number' ? data.messageCount : 0,
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

function mapAI(id: string, data: DocumentData): GroupAI {
  return {
    id,
    groupId: String(data.groupId || ''),
    modelId: String(data.modelId || ''),
    handle: String(data.handle || id),
    displayName: String(data.displayName || id),
    systemPrompt: String(data.systemPrompt || ''),
    addedBy: String(data.addedBy || ''),
    createdAt: toDate(data.createdAt),
  };
}

function mapMessage(id: string, data: DocumentData): GroupMessage {
  return {
    id,
    groupId: String(data.groupId || ''),
    senderType: data.senderType === 'ai' ? 'ai' : 'user',
    senderId: String(data.senderId || ''),
    senderName: String(data.senderName || 'User'),
    modelId: String(data.modelId || ''),
    targetHandles: Array.isArray(data.targetHandles)
      ? data.targetHandles.filter((t): t is string => typeof t === 'string').slice(0, MAX_TARGET_HANDLES)
      : [],
    content: String(data.content || ''),
    createdAt: toDate(data.createdAt),
  };
}

export async function loadAccessibleGroups(uid: string): Promise<Group[]> {
  const path = 'groups';
  try {
    const publicQuery = query(collection(db, path), where('visibility', '==', 'public'), limit(30));
    const ownedQuery = query(collection(db, path), where('ownerId', '==', uid), limit(30));

    const [pubSnap, ownSnap] = await Promise.all([getDocs(publicQuery), getDocs(ownedQuery)]);
    const merged = new Map<string, Group>();
    pubSnap.forEach((d) => merged.set(d.id, mapGroup(d.id, d.data())));
    ownSnap.forEach((d) => merged.set(d.id, mapGroup(d.id, d.data())));

    return Array.from(merged.values()).sort((a, b) => {
      const ta = a.updatedAt?.getTime() || a.createdAt?.getTime() || 0;
      const tb = b.updatedAt?.getTime() || b.createdAt?.getTime() || 0;
      return tb - ta;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchGroupById(groupId: string): Promise<Group | null> {
  const path = `groups/${groupId}`;
  try {
    const snap = await getDoc(doc(db, 'groups', groupId));
    if (!snap.exists()) return null;
    return mapGroup(snap.id, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createGroup(params: {
  name: string;
  description: string;
  visibility: GroupVisibility;
  ownerId: string;
  ownerName: string;
}): Promise<Group> {
  const groupId = generateDocId('grp');
  const path = `groups/${groupId}`;
  const cleanName = params.name.trim().slice(0, MAX_GROUP_NAME);
  const cleanDesc = params.description.trim().slice(0, MAX_GROUP_DESCRIPTION);
  const cleanOwnerName = (params.ownerName.trim() || 'Member').slice(0, MAX_DISPLAY_NAME);

  try {
    const groupRef = doc(db, 'groups', groupId);
    const memberRef = doc(db, 'groups', groupId, 'members', params.ownerId);

    const batch = writeBatch(db);
    batch.set(groupRef, {
      name: cleanName,
      description: cleanDesc,
      ownerId: params.ownerId,
      ownerName: cleanOwnerName,
      visibility: params.visibility,
      aiCount: 0,
      messageCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(memberRef, {
      uid: params.ownerId,
      displayName: cleanOwnerName,
      role: 'owner',
      joinedAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      id: groupId,
      name: cleanName,
      description: cleanDesc,
      ownerId: params.ownerId,
      ownerName: cleanOwnerName,
      visibility: params.visibility,
      aiCount: 0,
      messageCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGroupDetails(
  groupId: string,
  updates: { name: string; description: string; visibility: GroupVisibility }
): Promise<void> {
  const path = `groups/${groupId}`;
  try {
    await updateDoc(doc(db, 'groups', groupId), {
      name: updates.name.trim().slice(0, MAX_GROUP_NAME),
      description: updates.description.trim().slice(0, MAX_GROUP_DESCRIPTION),
      visibility: updates.visibility,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteGroupById(groupId: string): Promise<void> {
  const path = `groups/${groupId}`;
  try {
    await deleteDoc(doc(db, 'groups', groupId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function joinGroupAsMember(
  groupId: string,
  uid: string,
  displayName: string,
  isOwner: boolean
): Promise<void> {
  const path = `groups/${groupId}/members/${uid}`;
  try {
    const ref = doc(db, 'groups', groupId, 'members', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        displayName: (displayName.trim() || 'Member').slice(0, MAX_DISPLAY_NAME),
        role: isOwner ? 'owner' : 'member',
        joinedAt: serverTimestamp(),
      });
    }
  } catch {
    // Membership creation is best-effort for public rooms
  }
}

export async function addAIToGroup(params: {
  groupId: string;
  modelId: string;
  handle: string;
  displayName: string;
  systemPrompt: string;
  addedBy: string;
}): Promise<GroupAI> {
  const cleanHandle = sanitizeHandle(params.handle);
  const path = `groups/${params.groupId}/ais/${cleanHandle}`;
  const cleanDisplay = (params.displayName.trim() || params.modelId).slice(0, MAX_AI_DISPLAY_NAME);
  const cleanPrompt = params.systemPrompt.trim().slice(0, MAX_SYSTEM_PROMPT);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'groups', params.groupId, 'ais', cleanHandle), {
      groupId: params.groupId,
      modelId: params.modelId.trim().slice(0, 120),
      handle: cleanHandle,
      displayName: cleanDisplay,
      systemPrompt: cleanPrompt,
      addedBy: params.addedBy,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'groups', params.groupId), {
      aiCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      id: cleanHandle,
      groupId: params.groupId,
      modelId: params.modelId.trim(),
      handle: cleanHandle,
      displayName: cleanDisplay,
      systemPrompt: cleanPrompt,
      addedBy: params.addedBy,
      createdAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGroupAI(
  groupId: string,
  handle: string,
  updates: { displayName: string; systemPrompt: string }
): Promise<void> {
  const path = `groups/${groupId}/ais/${handle}`;
  try {
    await updateDoc(doc(db, 'groups', groupId, 'ais', handle), {
      displayName: updates.displayName.trim().slice(0, MAX_AI_DISPLAY_NAME),
      systemPrompt: updates.systemPrompt.trim().slice(0, MAX_SYSTEM_PROMPT),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeAIFromGroup(groupId: string, handle: string): Promise<void> {
  const path = `groups/${groupId}/ais/${handle}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'groups', groupId, 'ais', handle));
    batch.update(doc(db, 'groups', groupId), {
      aiCount: increment(-1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createGroupMessage(params: {
  groupId: string;
  senderType: 'user' | 'ai';
  senderId: string;
  senderName: string;
  modelId: string;
  targetHandles: string[];
  content: string;
}): Promise<string> {
  const messageId = generateDocId('msg');
  const path = `groups/${params.groupId}/messages/${messageId}`;
  const cleanContent = params.content.trim().slice(0, MAX_MESSAGE_CONTENT);
  if (!cleanContent) return messageId;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'groups', params.groupId, 'messages', messageId), {
      groupId: params.groupId,
      senderType: params.senderType,
      senderId: params.senderId,
      senderName: params.senderName.trim().slice(0, MAX_DISPLAY_NAME),
      modelId: params.modelId.trim().slice(0, 120),
      targetHandles: params.targetHandles.slice(0, MAX_TARGET_HANDLES),
      content: cleanContent,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'groups', params.groupId), {
      messageCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return messageId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveUserDisplayName(uid: string, displayName: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await setDoc(doc(db, 'users', uid), {
      uid,
      displayName: (displayName.trim() || 'Member').slice(0, MAX_DISPLAY_NAME),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadUserDisplayName(uid: string): Promise<string | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const val = snap.data().displayName;
    return typeof val === 'string' && val.trim() ? val : null;
  } catch {
    return null;
  }
}

export function subscribeGroupAIs(
  groupId: string,
  onData: (ais: GroupAI[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = `groups/${groupId}/ais`;
  const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => mapAI(d.id, d.data())));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeGroupMessages(
  groupId: string,
  onData: (messages: GroupMessage[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = `groups/${groupId}/messages`;
  const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => mapMessage(d.id, d.data())));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}
