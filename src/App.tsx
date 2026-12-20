import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { EventConfig, LiveState, SocialPost, SyncSnapshot } from './types';
import {
  AwardsSyncClient,
  buildJoinUrl,
  getFirebaseUrlFromUrl,
  getRoomCodeFromUrl,
  loadLocalSnapshot,
  type StoredProfile,
  type SyncTransport,
} from './lib/sync';
import { applyAvatars } from './lib/avatars';
import { SocialClient, type SocialState } from './lib/social';
import { WinnerImageStore, type WinnerImages } from './lib/winnerImages';
import { voteKey } from './lib/voting';
import { migrateConfig } from './data/defaultEvent';
import { TVStage } from './components/TVStage';
import { VoteView } from './components/VoteView';
import { HostPanel } from './components/HostPanel';
import { SummaryView } from './components/SummaryView';

type AppMode = 'tv' | 'vote' | 'host' | 'summary';

function getInitialMode(): AppMode {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode');
  if (mode === 'vote' || mode === 'host' || mode === 'tv' || mode === 'summary') return mode;
  // Auto-open vote mode if launched inside Telegram Mini App without explicit mode
  if (window.Telegram?.WebApp?.initDataUnsafe?.user) return 'vote';
  return 'tv';
}

export function App() {
  const [mode, setMode] = useState<AppMode>(getInitialMode);
  const [roomCode] = useState(() => getRoomCodeFromUrl() || 'FUR26');
  const [initialFb] = useState(() => getFirebaseUrlFromUrl() || '');

  const [snapshot, setSnapshot] = useState<SyncSnapshot>(() => {
    const snap = loadLocalSnapshot(roomCode);
    if (initialFb) {
      snap.config.firebaseDatabaseUrl = initialFb;
    }
    return snap;
  });
  const [transport, setTransport] = useState<SyncTransport>(
    initialFb || snapshot.config.firebaseDatabaseUrl ? 'firebase' : 'local'
  );

  const clientRef = useRef<AwardsSyncClient | null>(null);
  const [social, setSocial] = useState<SocialState>({ comments: [], moments: [], winner: { key: null, counts: {} } });
  const socialRef = useRef<SocialClient | null>(null);
  const [winnerImages, setWinnerImages] = useState<WinnerImages>({});
  const imagesRef = useRef<WinnerImageStore | null>(null);
  const [avatarOverrides, setAvatarOverrides] = useState<Record<string, string>>({});
  // Migraciones de datos guardados (también para Host, para que los índices de slide coincidan).
  const baseConfig = useMemo(() => migrateConfig(snapshot.config), [snapshot.config]);
  const config = useMemo(() => applyAvatars(baseConfig, avatarOverrides), [baseConfig, avatarOverrides]);

  useEffect(() => {
    const client = new AwardsSyncClient(
      roomCode,
      initialFb || snapshot.config.firebaseDatabaseUrl || '',
      (nextSnap, nextTransport) => {
        setSnapshot(nextSnap);
        setTransport(nextTransport);
      },
      setAvatarOverrides
    );
    clientRef.current = client;
    client.start();
    return () => {
      client.stop();
      clientRef.current = null;
    };
    // Intentionally initialize once per roomCode
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode]);

  // Imágenes de ganador (solo las necesitan TV y Host).
  useEffect(() => {
    if (mode === 'vote') return;
    const store = new WinnerImageStore(roomCode, initialFb || snapshot.config.firebaseDatabaseUrl || '', setWinnerImages);
    imagesRef.current = store;
    store.start();
    return () => {
      store.stop();
      imagesRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode, mode]);
  const handleSetWinnerImage = useCallback((categoryId: string, dataUrl: string | null) => {
    void imagesRef.current?.set(categoryId, dataUrl);
  }, []);

  // Comentarios / momentos / reacciones: cada pantalla consulta solo lo que necesita.
  useEffect(() => {
    const client = new SocialClient(roomCode, initialFb || snapshot.config.firebaseDatabaseUrl || '', setSocial);
    socialRef.current = client;
    client.start();
    return () => {
      client.stop();
      socialRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode]);

  const currentSlide = baseConfig.slides[snapshot.live.currentSlideIndex];
  const onMomentSlide = currentSlide?.kind === 'moment';
  const winnerKey =
    currentSlide?.kind === 'category' && currentSlide.categoryId && snapshot.live.categoryStage === 'winner'
      ? voteKey(currentSlide.categoryId, snapshot.live)
      : null;
  useEffect(() => {
    socialRef.current?.setWatch({
      comments: mode === 'tv',
      moments: onMomentSlide,
      winnerKey,
    });
  }, [mode, onMomentSlide, winnerKey]);

  const handlePostSocial = useCallback((kind: 'comments' | 'moments', post: SocialPost) => {
    void socialRef.current?.postPost(kind, post);
  }, []);
  const handleDeleteSocial = useCallback((kind: 'comments' | 'moments', id: string) => {
    void socialRef.current?.deletePost(kind, id);
  }, []);
  const handleClearComments = useCallback(() => {
    void socialRef.current?.clearComments();
  }, []);
  const handleReactMoment = useCallback((id: string, emoji: string) => {
    void socialRef.current?.reactMoment(id, emoji);
  }, []);
  const handleReactWinner = useCallback((key: string, emoji: string) => {
    void socialRef.current?.reactWinner(key, emoji);
  }, []);

  const switchMode = useCallback(
    (nextMode: AppMode) => {
      setMode(nextMode);
      const url = new URL(window.location.href);
      url.searchParams.set('mode', nextMode);
      url.searchParams.set('room', roomCode);
      window.history.replaceState({}, '', url.toString());
    },
    [roomCode]
  );

  const handleUpdateLive = useCallback((patch: Partial<LiveState>) => {
    setSnapshot((prev) => {
      const nextLive: LiveState = { ...prev.live, ...patch };
      clientRef.current?.pushLive(nextLive);
      return { ...prev, live: nextLive, updatedAt: Date.now() };
    });
  }, []);

  const handleUpdateConfig = useCallback((nextConfig: EventConfig) => {
    setSnapshot((prev) => {
      const prevFb = prev.config.firebaseDatabaseUrl;
      const nextFb = nextConfig.firebaseDatabaseUrl;
      if (nextFb !== prevFb) {
        clientRef.current?.updateFirebaseUrl(nextFb);
      }
      clientRef.current?.pushConfig(nextConfig);
      return { ...prev, config: nextConfig, updatedAt: Date.now() };
    });
  }, []);

  const handleCastVote = useCallback((categoryId: string, voterToken: string, candidateId: string) => {
    clientRef.current?.castVote(categoryId, voterToken, candidateId);
  }, []);

  const handleChangeAvatar = useCallback((participantId: string, dataUrl: string | null) => {
    clientRef.current?.setAvatarOverride(participantId, dataUrl);
  }, []);

  const handleClearCategoryVotes = useCallback((categoryId: string) => {
    clientRef.current?.clearCategoryVotes(categoryId);
  }, []);

  const handleSendPresence = useCallback((token: string, profile: StoredProfile) => {
    clientRef.current?.sendPresence({
      token,
      participantId: profile.participantId,
      name: profile.name,
      telegram: profile.telegram,
      lastSeen: Date.now(),
    });
  }, []);

  const handleResetAll = useCallback((config: EventConfig, live: LiveState) => {
    clientRef.current?.resetAll(config, live);
  }, []);

  const joinUrl = useMemo(() => {
    const tgBase = snapshot.config.telegramBotUrl?.trim();
    if (tgBase) {
      const clean = tgBase.replace(/\/+$/, '');
      const sep = clean.includes('?') ? '&' : '?';
      return `${clean}${sep}startapp=${encodeURIComponent(roomCode)}`;
    }
    return buildJoinUrl(roomCode, 'vote', snapshot.config.firebaseDatabaseUrl);
  }, [roomCode, snapshot.config.telegramBotUrl, snapshot.config.firebaseDatabaseUrl]);
  const hostUrl = useMemo(
    () => buildJoinUrl(roomCode, 'host', snapshot.config.firebaseDatabaseUrl),
    [roomCode, snapshot.config.firebaseDatabaseUrl]
  );

  if (mode === 'summary') {
    return <SummaryView config={config} live={snapshot.live} votes={snapshot.votes} winnerImages={winnerImages} />;
  }

  if (mode === 'vote') {
    return (
      <VoteView
        config={config}
        live={snapshot.live}
        votes={snapshot.votes}
        presence={snapshot.presence}
        onCastVote={handleCastVote}
        onChangeAvatar={handleChangeAvatar}
        social={social}
        onPostSocial={handlePostSocial}
        onReactMoment={handleReactMoment}
        onReactWinner={handleReactWinner}
        onSendPresence={handleSendPresence}
        onSwitchMode={(m) => switchMode(m)}
      />
    );
  }

  if (mode === 'host') {
    return (
      <HostPanel
        config={baseConfig}
        live={snapshot.live}
        votes={snapshot.votes}
        presence={snapshot.presence}
        transport={transport}
        onUpdateLive={handleUpdateLive}
        onUpdateConfig={handleUpdateConfig}
        onClearCategoryVotes={handleClearCategoryVotes}
        social={social}
        onDeleteSocial={handleDeleteSocial}
        onClearComments={handleClearComments}
        winnerImages={winnerImages}
        onSetWinnerImage={handleSetWinnerImage}
        onResetAll={handleResetAll}
        onSwitchMode={(m) => switchMode(m)}
      />
    );
  }

  return (
    <TVStage
      config={config}
      live={snapshot.live}
      votes={snapshot.votes}
      presence={snapshot.presence}
      joinUrl={joinUrl}
      hostUrl={hostUrl}
      transport={transport}
      onOpenHost={() => switchMode('host')}
      onOpenVote={() => switchMode('vote')}
      onLocalLiveChange={handleUpdateLive}
      social={social}
      winnerImages={winnerImages}
    />
  );
}

export default App;
