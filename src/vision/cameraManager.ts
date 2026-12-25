import type { CameraConstraintsConfig, CameraStatus } from './visionTypes';

export interface CameraStateSnapshot {
  status: CameraStatus;
  errorMessage: string | null;
}

type CameraStatusListener = (snapshot: CameraStateSnapshot) => void;

const DEFAULT_CONSTRAINTS: CameraConstraintsConfig = {
  width: 640,
  height: 480,
  frameRate: 30,
  facingMode: 'user',
};

const VIDEO_READY_TIMEOUT_MS = 5000;

function mapCameraError(error: unknown): { status: CameraStatus; message: string } {
  if (error instanceof DOMException) {
    switch (error.name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return {
          status: 'denied',
          message: 'Camera permission was denied. Allow webcam access in browser settings.',
        };
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return {
          status: 'unavailable',
          message: 'No webcam device was found on this system.',
        };
      case 'NotReadableError':
      case 'TrackStartError':
        return {
          status: 'error',
          message: 'Webcam is currently in use by another application.',
        };
      case 'OverconstrainedError':
        return {
          status: 'error',
          message: 'Requested webcam resolution or frame rate is not supported.',
        };
      default:
        return {
          status: 'error',
          message: error.message || 'Unable to access the webcam.',
        };
    }
  }

  return {
    status: 'error',
    message: error instanceof Error ? error.message : 'Unable to access the webcam.',
  };
}

/**
 * Manages webcam MediaStream acquisition, video element attachment,
 * genuine video-frame readiness, permission errors, and track cleanup.
 */
export class CameraManager {
  private stream: MediaStream | null = null;
  private videoElement: HTMLVideoElement | null = null;
  private status: CameraStatus = 'idle';
  private errorMessage: string | null = null;
  private startPromise: Promise<MediaStream | null> | null = null;
  private disposed = false;
  private attachSequence = 0;
  private startSequence = 0;
  private readonly listeners = new Set<CameraStatusListener>();
  private readonly config: CameraConstraintsConfig;

  constructor(config: Partial<CameraConstraintsConfig> = {}) {
    this.config = { ...DEFAULT_CONSTRAINTS, ...config };
  }

  public getStatus(): CameraStatus {
    return this.status;
  }

  public getErrorMessage(): string | null {
    return this.errorMessage;
  }

  public getStream(): MediaStream | null {
    return this.stream;
  }

  public onStatusChange(listener: CameraStatusListener): () => void {
    this.listeners.add(listener);
    listener({ status: this.status, errorMessage: this.errorMessage });
    return () => {
      this.listeners.delete(listener);
    };
  }

  public attachVideo(videoElement: HTMLVideoElement | null): void {
    this.attachSequence += 1;
    const currentAttachId = this.attachSequence;
    this.videoElement = videoElement;

    if (!videoElement) {
      return;
    }

    videoElement.muted = true;
    videoElement.playsInline = true;
    videoElement.autoplay = true;

    if (this.stream) {
      void this.bindStreamAndPlay(videoElement, this.stream, currentAttachId);
    }
  }

  public async start(videoElement?: HTMLVideoElement | null): Promise<MediaStream | null> {
    this.disposed = false;

    if (videoElement !== undefined) {
      this.attachVideo(videoElement);
    }

    if (this.stream && this.status === 'active') {
      if (this.videoElement) {
        await this.bindStreamAndPlay(
          this.videoElement,
          this.stream,
          this.attachSequence,
        );
      }
      return this.stream;
    }

    if (this.startPromise) {
      return this.startPromise;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      this.updateState(
        'unavailable',
        'Webcam capture is not supported in this browser or context.',
      );
      return null;
    }

    const currentStartId = ++this.startSequence;
    this.updateState('starting', null);

    this.startPromise = navigator.mediaDevices
      .getUserMedia({
        audio: false,
        video: {
          width: { ideal: this.config.width },
          height: { ideal: this.config.height },
          frameRate: { ideal: this.config.frameRate },
          facingMode: this.config.facingMode,
        },
      })
      .then(async (mediaStream) => {
        // Stop immediately if stop() or dispose() ran while waiting for permission.
        if (
          this.disposed ||
          this.startSequence !== currentStartId ||
          this.status !== 'starting'
        ) {
          this.stopTracks(mediaStream);
          return null;
        }

        this.stream = mediaStream;
        for (const track of mediaStream.getVideoTracks()) {
          track.addEventListener('ended', () => {
            if (this.stream === mediaStream && !this.disposed) {
              this.stop();
              this.updateState(
                'unavailable',
                'Webcam stream ended unexpectedly.',
              );
            }
          });
        }

        if (this.videoElement) {
          await this.bindStreamAndPlay(
            this.videoElement,
            mediaStream,
            this.attachSequence,
          );
        }

        return mediaStream;
      })
      .catch((error: unknown) => {
        if (
          !this.disposed &&
          this.startSequence === currentStartId &&
          this.status === 'starting'
        ) {
          const mapped = mapCameraError(error);
          this.updateState(mapped.status, mapped.message);
        }
        return null;
      })
      .finally(() => {
        this.startPromise = null;
      });

    return this.startPromise;
  }

  public stop(): void {
    this.startSequence += 1;
    this.attachSequence += 1;
    const activeStream = this.stream;
    this.stream = null;

    if (activeStream) {
      this.stopTracks(activeStream);
    }

    if (this.videoElement) {
      this.videoElement.pause();
      this.videoElement.srcObject = null;
    }

    if (!this.disposed) {
      this.updateState('idle', null);
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.stop();
    this.listeners.clear();
    this.videoElement = null;
  }

  private async bindStreamAndPlay(
    video: HTMLVideoElement,
    stream: MediaStream,
    attachId: number,
  ): Promise<void> {
    if (video.srcObject !== stream) {
      video.srcObject = stream;
    }

    try {
      await this.waitForVideoReady(video);
      if (
        this.disposed ||
        this.stream !== stream ||
        this.attachSequence !== attachId
      ) {
        return;
      }

      if (this.status !== 'active') {
        this.updateState('active', null);
      }
    } catch (error: unknown) {
      if (
        this.disposed ||
        this.stream !== stream ||
        this.attachSequence !== attachId
      ) {
        return;
      }

      const message =
        error instanceof Error
          ? error.message
          : 'Webcam video failed to start playback.';
      this.stopTracks(stream);
      this.stream = null;
      this.updateState('error', message);
    }
  }

  private waitForVideoReady(video: HTMLVideoElement): Promise<void> {
    return new Promise((resolve, reject) => {
      let settled = false;

      const cleanup = (): void => {
        video.removeEventListener('loadeddata', onReady);
        video.removeEventListener('canplay', onReady);
        video.removeEventListener('error', onVideoError);
        window.clearTimeout(timeoutId);
      };

      const finish = (): void => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        resolve();
      };

      const fail = (reason: Error): void => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        reject(reason);
      };

      const onReady = (): void => {
        if (
          video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
          video.videoWidth > 0 &&
          video.videoHeight > 0
        ) {
          void video
            .play()
            .then(() => finish())
            .catch((err: unknown) => {
              fail(
                err instanceof Error
                  ? err
                  : new Error('Unable to play webcam video stream.'),
              );
            });
        }
      };

      const onVideoError = (): void => {
        fail(new Error('Webcam video element encountered a playback error.'));
      };

      const timeoutId = window.setTimeout(() => {
        if (
          video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
          video.videoWidth > 0
        ) {
          onReady();
        } else {
          fail(new Error('Timed out waiting for webcam video frames.'));
        }
      }, VIDEO_READY_TIMEOUT_MS);

      video.addEventListener('loadeddata', onReady);
      video.addEventListener('canplay', onReady);
      video.addEventListener('error', onVideoError);

      // If metadata/frames already arrived, trigger immediately.
      if (
        video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
        video.videoWidth > 0
      ) {
        onReady();
      } else {
        void video.play().catch(() => {
          // Wait for loadeddata/canplay if play() requires loaded metadata first.
        });
      }
    });
  }

  private stopTracks(stream: MediaStream): void {
    for (const track of stream.getTracks()) {
      track.stop();
    }
  }

  private updateState(status: CameraStatus, errorMessage: string | null): void {
    this.status = status;
    this.errorMessage = errorMessage;
    for (const listener of this.listeners) {
      listener({ status, errorMessage });
    }
  }
}
