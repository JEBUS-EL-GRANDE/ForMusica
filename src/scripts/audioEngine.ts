import * as THREE from 'three';
import { MENU_TRACKS, WORLDS, type TrackId, type WorldId } from '../data/tracks';

export interface AudioFrame {
  bass: number;
  mid: number;
  high: number;
  overall: number;
  bins: Uint8Array;
}

export class MusicVideoEngine {
  private videos = new Map<TrackId, HTMLVideoElement>();
  private textures = new Map<TrackId, THREE.VideoTexture>();
  private activeTrack: TrackId = 'musica2';
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private gainNode: GainNode | null = null;
  private freqData = new Uint8Array(64);
  private muted = true;
  private audioWired = false;
  private pendingAutoUnlock = false;

  constructor() {
    for (const id of MENU_TRACKS) {
      const cfg = WORLDS[id];
      const video = document.createElement('video');
      video.src = cfg.videoUrl;
      video.loop = true;
      video.muted = true;
      video.playsInline = true;
      video.preload = 'metadata';
      video.crossOrigin = 'anonymous';
      this.videos.set(id, video);

      const tex = new THREE.VideoTexture(video);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      this.textures.set(id, tex);
    }
  }

  getTexture(trackId: TrackId): THREE.VideoTexture {
    return this.textures.get(trackId)!;
  }

  getActiveVideo(): HTMLVideoElement {
    return this.videos.get(this.activeTrack)!;
  }

  getActiveTrackId(): TrackId {
    return this.activeTrack;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private ensureAudioGraph(): void {
    if (this.audioWired) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AudioCtx();
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.82;
      this.gainNode = this.audioCtx.createGain();
      this.gainNode.gain.value = 0.9;

      for (const [, video] of this.videos) {
        const src = this.audioCtx.createMediaElementSource(video);
        src.connect(this.gainNode);
      }
      this.gainNode.connect(this.analyser);
      this.analyser.connect(this.audioCtx.destination);
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      this.audioWired = true;
    } catch {
      // Fallback if Web Audio API unavailable
    }
  }

  async unlockAudio(): Promise<void> {
    this.pendingAutoUnlock = false;
    this.ensureAudioGraph();
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume();
    }
    this.muted = false;
    for (const [id, video] of this.videos) {
      video.muted = id !== this.activeTrack;
    }
  }

  async toggleMute(): Promise<boolean> {
    if (this.muted) {
      await this.unlockAudio();
    } else {
      this.muted = true;
      this.pendingAutoUnlock = false;
      for (const [, video] of this.videos) {
        video.muted = true;
      }
    }
    return this.muted;
  }

  /** Unmute automatically after the browser blocks sound autoplay (needs a user gesture). */
  async resumePendingAudio(): Promise<void> {
    if (this.pendingAutoUnlock) {
      await this.unlockAudio();
      const v = this.getActiveVideo();
      if (v.paused) await v.play().catch(() => {});
    }
  }

  async switchToWorld(worldId: WorldId, unmuteIfInteracted = false): Promise<void> {
    const targetTrack: TrackId =
      worldId === 'home' ? this.activeTrack : worldId;
    this.activeTrack = targetTrack;

    if (unmuteIfInteracted) {
      await this.unlockAudio();
    }

    for (const [id, video] of this.videos) {
      if (id === targetTrack) {
        video.muted = this.muted;
        try {
          await video.play();
        } catch {
          video.muted = true;
          await video.play().catch(() => {});
        }
      } else {
        video.muted = true;
        // Keep background screens softly alive on idle or pause off-screen ones to save decode bandwidth
        if (worldId !== 'home') {
          video.pause();
        }
      }
    }
  }

  async togglePlayPause(): Promise<boolean> {
    const v = this.getActiveVideo();
    if (v.paused) {
      await v.play().catch(() => {});
      return true;
    }
    v.pause();
    return false;
  }

  seekToNormalized(ratio: number): void {
    const v = this.getActiveVideo();
    if (Number.isFinite(v.duration) && v.duration > 0) {
      v.currentTime = Math.max(0, Math.min(1, ratio)) * v.duration;
    }
  }

  async startInitialPreview(): Promise<void> {
    this.ensureAudioGraph();
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    const v = this.getActiveVideo();

    // Try to start with sound (works if the browser already allows it)
    this.muted = false;
    for (const [id, video] of this.videos) {
      video.muted = id !== this.activeTrack;
    }
    try {
      await v.play();
      return;
    } catch {
      // Autoplay with sound blocked -> start muted and unmute on first gesture
    }

    this.muted = true;
    this.pendingAutoUnlock = true;
    for (const [, video] of this.videos) {
      video.muted = true;
    }
    await v.play().catch(() => {});
  }

  getAudioFrame(elapsedTime: number): AudioFrame {
    const v = this.getActiveVideo();
    if (this.analyser && !this.muted && !v.paused) {
      this.analyser.getByteFrequencyData(this.freqData);
      let bass = 0;
      let mid = 0;
      let high = 0;
      const n = this.freqData.length;
      for (let i = 0; i < n; i++) {
        const val = this.freqData[i] / 255;
        if (i < 6) bass += val;
        else if (i < 22) mid += val;
        else high += val;
      }
      bass /= 6;
      mid /= 16;
      high /= Math.max(1, n - 22);
      return {
        bass,
        mid,
        high,
        overall: bass * 0.5 + mid * 0.35 + high * 0.15,
        bins: this.freqData,
      };
    }

    // Subtle synthetic ambient pulse when muted or before user unlocks audio
    const pulse = (Math.sin(elapsedTime * 2.2) * 0.5 + 0.5) * 0.25;
    for (let i = 0; i < this.freqData.length; i++) {
      const wave = Math.sin(elapsedTime * 3.1 + i * 0.45) * 0.5 + 0.5;
      this.freqData[i] = Math.floor((wave * 0.28 + pulse * 0.2) * 255);
    }
    return {
      bass: pulse,
      mid: pulse * 0.8,
      high: pulse * 0.6,
      overall: pulse,
      bins: this.freqData,
    };
  }

  dispose(): void {
    for (const [, tex] of this.textures) tex.dispose();
    for (const [, v] of this.videos) {
      v.pause();
      v.removeAttribute('src');
      v.load();
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
    }
  }
}
