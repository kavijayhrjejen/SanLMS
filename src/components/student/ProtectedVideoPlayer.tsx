import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Lock,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Lesson } from '../../types/lms';
import { useAuth } from '../../context/AuthContext';
import { formatShortDate, sanitizeExternalUrl } from '../../lib/urlSafety';

interface ProtectedVideoPlayerProps {
  lesson: Lesson;
  batchName: string;
  onBack: () => void;
}

type PlaybackState = 'unstarted' | 'buffering' | 'playing' | 'paused' | 'ended';

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (vol: number) => void;
  mute: () => void;
  unMute: () => void;
  setPlaybackRate: (rate: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: Record<string, unknown>
      ) => YTPlayerInstance;
      PlayerState?: {
        UNSTARTED: number;
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
        CUED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

const WATERMARK_ZONES = [
  { left: '6%', top: '12%' },
  { left: '46%', top: '15%' },
  { left: '12%', top: '68%' },
  { left: '44%', top: '72%' },
  { left: '24%', top: '42%' },
  { left: '50%', top: '46%' },
];

const SPEEDS = [1, 1.25, 1.5, 2];

function formatTime(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function buildNoCookieEmbedUrl(videoId: string): string {
  const safeId = encodeURIComponent(videoId.trim());
  const base = `https://www.youtube-nocookie.com/embed/${safeId}?controls=0&rel=0&modestbranding=1&iv_load_policy=3&disablekb=1&playsinline=1&enablejsapi=1&fs=0`;
  if (typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.origin)) {
    return `${base}&origin=${encodeURIComponent(window.location.origin)}`;
  }
  return base;
}

function loadYouTubeApi(): Promise<void> {
  return new Promise((resolve) => {
    if (window.YT && window.YT.Player) {
      resolve();
      return;
    }
    const existing = document.getElementById('yt-iframe-api');
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      resolve();
    };
    if (!existing) {
      const script = document.createElement('script');
      script.id = 'yt-iframe-api';
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      document.head.appendChild(script);
    }
  });
}

export function ProtectedVideoPlayer({
  lesson,
  batchName,
  onBack,
}: ProtectedVideoPlayerProps) {
  const { user, pushToast } = useAuth();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const pendingPlayRef = useRef(false);

  const [playerReady, setPlayerReady] = useState(false);
  const [playbackState, setPlaybackState] = useState<PlaybackState>('unstarted');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(Math.max(60, lesson.duration_minutes * 60));
  const [volume, setVolume] = useState(85);
  const [isMuted, setIsMuted] = useState(false);
  const [speedIndex, setSpeedIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [watermarkIdx, setWatermarkIdx] = useState(0);
  const [copiedDrive, setCopiedDrive] = useState(false);

  const isPlaying = playbackState === 'playing' || playbackState === 'buffering';
  const playbackSpeed = SPEEDS[speedIndex];
  const safeDriveUrl = sanitizeExternalUrl(lesson.drive_tute_url);
  const embedUrl = buildNoCookieEmbedUrl(lesson.youtube_video_id);

  // Attach YouTube IFrame API controller to the youtube-nocookie iframe
  useEffect(() => {
    let active = true;
    pendingPlayRef.current = false;
    setPlayerReady(false);
    setPlaybackState('unstarted');
    setCurrentTime(0);

    loadYouTubeApi().then(() => {
      if (!active || !iframeRef.current || !window.YT?.Player) return;

      const player = new window.YT.Player(iframeRef.current, {
        events: {
          onReady: () => {
            if (!active) return;
            setPlayerReady(true);
            try {
              const dur = player.getDuration();
              if (dur > 0) setDuration(dur);
              player.setVolume(volume);
              if (pendingPlayRef.current) {
                pendingPlayRef.current = false;
                setPlaybackState('buffering');
                player.playVideo();
              }
            } catch {
              // ignore init timing error
            }
          },
          onStateChange: (ev: { data: number }) => {
            if (!active) return;
            const states = window.YT?.PlayerState;
            const PLAYING = states?.PLAYING ?? 1;
            const PAUSED = states?.PAUSED ?? 2;
            const ENDED = states?.ENDED ?? 0;
            const BUFFERING = states?.BUFFERING ?? 3;

            if (ev.data === PLAYING) {
              setPlaybackState('playing');
            } else if (ev.data === PAUSED) {
              setPlaybackState('paused');
            } else if (ev.data === ENDED) {
              setPlaybackState('ended');
            } else if (ev.data === BUFFERING) {
              setPlaybackState('buffering');
            }
          },
        },
      });

      playerRef.current = player;
    });

    return () => {
      active = false;
      try {
        playerRef.current?.destroy();
      } catch {
        // ignore cleanup error
      }
      playerRef.current = null;
    };
  }, [lesson.youtube_video_id]);

  // Poll current playback time cleanly while playing
  useEffect(() => {
    if (!playerReady || playbackState !== 'playing') return;
    const id = window.setInterval(() => {
      try {
        const t = playerRef.current?.getCurrentTime();
        const d = playerRef.current?.getDuration();
        if (typeof t === 'number' && !Number.isNaN(t)) setCurrentTime(t);
        if (typeof d === 'number' && d > 0) setDuration(d);
      } catch {
        // ignore
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [playerReady, playbackState]);

  // Dynamic moving watermark reposition every 4.5 seconds
  useEffect(() => {
    const id = window.setInterval(() => {
      setWatermarkIdx((prev) => {
        let next = Math.floor(Math.random() * WATERMARK_ZONES.length);
        if (next === prev) next = (prev + 1) % WATERMARK_ZONES.length;
        return next;
      });
    }, 4500);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const handleFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleFs);
    return () => document.removeEventListener('fullscreenchange', handleFs);
  }, []);

  const togglePlay = () => {
    if (!playerRef.current || !playerReady) {
      pendingPlayRef.current = true;
      return;
    }
    if (isPlaying) {
      // Optimistically show pause overlay immediately so YouTube's "More videos" drawer never flashes
      setPlaybackState('paused');
      playerRef.current.pauseVideo();
    } else {
      if (playbackState === 'ended') {
        playerRef.current.seekTo(0, true);
        setCurrentTime(0);
      }
      setPlaybackState('playing');
      playerRef.current.playVideo();
    }
  };

  const handleSeek = (val: number) => {
    setCurrentTime(val);
    if (playerRef.current && playerReady) {
      playerRef.current.seekTo(val, true);
    }
  };

  const handleVolumeChange = (val: number) => {
    setVolume(val);
    if (val > 0 && isMuted) {
      setIsMuted(false);
      playerRef.current?.unMute();
    }
    playerRef.current?.setVolume(val);
  };

  const toggleMute = () => {
    if (!playerRef.current) return;
    if (isMuted) {
      playerRef.current.unMute();
      setIsMuted(false);
    } else {
      playerRef.current.mute();
      setIsMuted(true);
    }
  };

  const cycleSpeed = () => {
    const nextIdx = (speedIndex + 1) % SPEEDS.length;
    setSpeedIndex(nextIdx);
    playerRef.current?.setPlaybackRate(SPEEDS[nextIdx]);
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleCopyDrive = () => {
    if (!safeDriveUrl) return;
    navigator.clipboard?.writeText(safeDriveUrl).catch(() => {});
    setCopiedDrive(true);
    pushToast('Google Drive view-only link copied');
    window.setTimeout(() => setCopiedDrive(false), 2000);
  };

  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const zone = WATERMARK_ZONES[watermarkIdx];
  const watermarkLabel = `${user?.full_name || 'Student'} • ${user?.phone || user?.student_code || user?.email || ''}`;
  const showCoverOverlay =
    playbackState === 'unstarted' || playbackState === 'paused' || playbackState === 'ended';

  return (
    <div className="space-y-5">
      {/* Top Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E4E4E7]">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#0A0A0A] hover:text-[#D81B60] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Recordings</span>
        </button>

        <span className="inline-flex items-center gap-1.5 text-xs text-neutral-600">
          <Lock className="w-3.5 h-3.5 text-[#D81B60]" />
          <span>Protected Lesson Playback · Watermarked Session</span>
        </span>
      </div>

      {/* Main Two-Column Lesson Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Protected 16:9 YouTube Player */}
        <div className="lg:col-span-8 space-y-4">
          <div
            ref={containerRef}
            className="bg-[#0A0A0A] border border-[#0A0A0A] rounded-sm overflow-hidden flex flex-col select-none"
          >
            {/* 16:9 Frame */}
            <div className="relative aspect-video w-full bg-[#0A0A0A] overflow-hidden">
              <iframe
                key={lesson.youtube_video_id}
                ref={iframeRef}
                src={embedUrl}
                title={lesson.title}
                tabIndex={-1}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
                className="w-full h-full border-0 pointer-events-none"
              />

              {/* Dynamic Moving Semi-Transparent Watermark */}
              <div
                className="absolute inset-0 pointer-events-none overflow-hidden z-20"
                aria-hidden="true"
              >
                <div
                  className="absolute px-2.5 py-1 text-[11px] sm:text-xs font-mono font-semibold tracking-wide text-white/35 bg-black/20 rounded-sm whitespace-nowrap transition-all duration-1000 ease-out"
                  style={{ left: zone.left, top: zone.top }}
                >
                  {watermarkLabel}
                </div>
              </div>

              {/* Transparent Click-Shield & Dark/Blurred Paused/Ended Cover Overlay */}
              <div
                role="button"
                tabIndex={0}
                onClick={togglePlay}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                    togglePlay();
                  }
                }}
                onContextMenu={(e) => e.preventDefault()}
                aria-label={
                  isPlaying
                    ? 'Pause lesson'
                    : playbackState === 'paused'
                      ? 'Paused — Click to Resume'
                      : playbackState === 'ended'
                        ? 'Lesson ended — Click to Replay'
                        : 'Play lesson'
                }
                className={`absolute inset-0 z-30 pointer-events-auto cursor-pointer flex items-center justify-center transition-all duration-200 ${
                  showCoverOverlay
                    ? 'bg-[#0A0A0A]/85 backdrop-blur-md'
                    : 'bg-transparent'
                }`}
              >
                {showCoverOverlay && (
                  <div className="flex flex-col items-center gap-3 px-6 py-5 text-center">
                    <div className="w-14 h-14 bg-[#0A0A0A] border-2 border-[#F4C400] rounded-sm flex items-center justify-center text-[#F4C400] shadow-lg">
                      {playbackState === 'ended' ? (
                        <RotateCcw className="w-6 h-6" />
                      ) : (
                        <Play className="w-6 h-6 fill-current ml-0.5" />
                      )}
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-bold tracking-tight text-white">
                        {playbackState === 'paused'
                          ? 'Paused — Click to Resume'
                          : playbackState === 'ended'
                            ? 'Lesson Ended — Click to Replay'
                            : playerReady
                              ? 'Click to Start Lesson'
                              : 'Loading Lesson...'}
                      </p>
                      <p className="text-[11px] font-mono text-neutral-400 max-w-xs truncate">
                        {lesson.lesson_number} · {lesson.title}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Custom Bottom Control Bar */}
            <div className="bg-[#0A0A0A] text-white px-4 py-3 border-t border-neutral-800 space-y-2.5 z-40">
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={0}
                  max={Math.floor(duration)}
                  value={Math.floor(currentTime)}
                  onChange={(e) => handleSeek(Number(e.target.value))}
                  aria-label="Seek timeline"
                  className="lms-slider w-full"
                  style={{
                    background: `linear-gradient(to right, #D81B60 0%, #D81B60 ${progressPercent}%, #27272A ${progressPercent}%, #27272A 100%)`,
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={togglePlay}
                    disabled={!playerReady}
                    className="w-8 h-8 flex items-center justify-center bg-[#F4C400] text-[#0A0A0A] hover:bg-[#e5b800] disabled:opacity-50 rounded-sm transition-colors cursor-pointer shrink-0"
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                  >
                    {isPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </button>

                  <span className="font-mono text-xs text-neutral-200 tabular-nums whitespace-nowrap">
                    {formatTime(currentTime)} <span className="text-neutral-500">/</span>{' '}
                    <span className="text-neutral-400">{formatTime(duration)}</span>
                  </span>

                  <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-neutral-800">
                    <button
                      type="button"
                      onClick={toggleMute}
                      className="text-neutral-300 hover:text-white cursor-pointer"
                      aria-label={isMuted ? 'Unmute' : 'Mute'}
                    >
                      {isMuted || volume === 0 ? (
                        <VolumeX className="w-4 h-4 text-[#D81B60]" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={isMuted ? 0 : volume}
                      onChange={(e) => handleVolumeChange(Number(e.target.value))}
                      aria-label="Volume"
                      className="lms-slider w-20"
                      style={{
                        background: `linear-gradient(to right, #F4C400 0%, #F4C400 ${isMuted ? 0 : volume}%, #27272A ${isMuted ? 0 : volume}%, #27272A 100%)`,
                      }}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleMute}
                    className="sm:hidden p-1.5 text-neutral-300 hover:text-white cursor-pointer"
                    aria-label={isMuted ? 'Unmute' : 'Mute'}
                  >
                    {isMuted ? <VolumeX className="w-4 h-4 text-[#D81B60]" /> : <Volume2 className="w-4 h-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={cycleSpeed}
                    className="px-2.5 py-1 font-mono text-[11px] font-semibold border border-neutral-700 hover:border-[#F4C400] text-neutral-200 rounded-sm transition-colors cursor-pointer tabular-nums"
                  >
                    {playbackSpeed}x
                  </button>

                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    className="p-1.5 text-neutral-300 hover:text-white border border-neutral-800 hover:border-neutral-600 rounded-sm transition-colors cursor-pointer"
                    aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                  >
                    {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Lesson Metadata */}
          <div className="bg-white border border-[#E4E4E7] rounded-sm p-5 space-y-2.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-500">
              <span className="font-mono font-semibold text-[#D81B60]">
                {lesson.lesson_number}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[#0A0A0A]">{batchName}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{lesson.month}</span>
              {lesson.created_at && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    Published {formatShortDate(lesson.created_at)}
                  </span>
                </>
              )}
            </div>
            <h2 className="text-lg font-bold tracking-tight text-[#0A0A0A]">
              {lesson.title}
            </h2>
            {lesson.description && (
              <p className="text-sm text-neutral-600 leading-relaxed">
                {lesson.description}
              </p>
            )}
          </div>
        </div>

        {/* Right: Adjacent Google Drive View-Only PDF Tute Panel */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="bg-white border border-[#E4E4E7] rounded-sm overflow-hidden">
            <div className="px-4 py-3.5 bg-[#0A0A0A] text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#F4C400] shrink-0" />
                <h3 className="text-xs font-semibold uppercase tracking-[0.06em]">
                  Lesson PDF Tute
                </h3>
              </div>
              {lesson.tute_pages > 0 && (
                <span className="text-[11px] font-mono text-neutral-400 tabular-nums">
                  {lesson.tute_pages} Pages
                </span>
              )}
            </div>

            <div className="p-4 space-y-4">
              {safeDriveUrl ? (
                <>
                  <div>
                    <p className="text-sm font-semibold text-[#0A0A0A] leading-snug">
                      {lesson.tute_title || 'Lesson Study Pack (PDF)'}
                    </p>
                    <p className="text-xs text-neutral-500 mt-1">
                      Hosted via Google Drive View-Only link for enrolled students.
                    </p>
                  </div>

                  <div className="p-3 bg-[#F7F7F6] border border-[#E4E4E7] rounded-sm text-xs space-y-1">
                    <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                      Google Drive Resource
                    </p>
                    <p className="font-mono text-[11px] text-neutral-700 truncate">
                      {safeDriveUrl}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <a
                      href={safeDriveUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 rounded-sm transition-colors whitespace-nowrap"
                    >
                      <span>Open Tute</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={handleCopyDrive}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#E4E4E7] hover:border-[#0A0A0A] text-[#0A0A0A] rounded-sm transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {copiedDrive ? (
                        <Check className="w-3.5 h-3.5 text-[#D81B60]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedDrive ? 'Copied' : 'Copy Link'}</span>
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-xs text-neutral-500">
                  No PDF tute link has been attached to this recording yet.
                </p>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
