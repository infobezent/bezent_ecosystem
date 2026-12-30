import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Alert, Badge, Button, Modal, Stack, Inline } from '../../../../design-system';
import { BezentIcon } from '../../../../design-system/icons';
import {
  drawPassportCropToCanvas,
  exportCroppedPassportPhoto,
  formatPhotoFileSize,
  loadAndValidatePassportPhoto,
  PASSPORT_PHOTO_RECOMMENDED_HEIGHT,
  PASSPORT_PHOTO_RECOMMENDED_WIDTH,
  type CropParams,
} from '../utils/passportPhotoValidation';
import type { PassportPhotoState } from './DocumentsSection';

export interface PassportPhotoUploadProps {
  value: PassportPhotoState;
  onChange: (next: PassportPhotoState) => void;
  onError?: (message: string | null) => void;
}

export function PassportPhotoUpload({ value, onChange, onError }: PassportPhotoUploadProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cropCanvasRef = useRef<HTMLCanvasElement>(null);
  const cropImageRef = useRef<HTMLImageElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    originOffsetX: number;
    originOffsetY: number;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    originOffsetX: 0,
    originOffsetY: 0,
  });

  const [localError, setLocalError] = useState<string | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isCropOpen, setIsCropOpen] = useState(false);
  const [cropSourceUrl, setCropSourceUrl] = useState<string>('');
  const [cropParams, setCropParams] = useState<CropParams>({ zoom: 1, offsetX: 0, offsetY: 0 });
  const [isApplyingCrop, setIsApplyingCrop] = useState(false);

  const reportError = (msg: string | null) => {
    setLocalError(msg);
    onError?.(msg);
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    reportError(null);

    const result = await loadAndValidatePassportPhoto(file);
    if (!result.valid) {
      reportError(result.error);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    onChange({
      file,
      fileName: file.name,
      fileSizeFormatted: formatPhotoFileSize(file.size),
      previewUrl: result.dataUrl,
      width: result.width,
      height: result.height,
      status: 'Pending',
    });

    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleRemove = () => {
    reportError(null);
    onChange({
      file: null,
      fileName: '',
      fileSizeFormatted: '',
      previewUrl: '',
      width: undefined,
      height: undefined,
      status: 'Pending',
    });
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const openCropModal = () => {
    if (!value.previewUrl) return;
    setCropSourceUrl(value.previewUrl);
    setCropParams({ zoom: 1, offsetX: 0, offsetY: 0 });
    setIsCropOpen(true);
  };

  useEffect(() => {
    if (!isCropOpen || !cropSourceUrl) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      cropImageRef.current = img;
      if (cropCanvasRef.current) {
        drawPassportCropToCanvas(cropCanvasRef.current, img, cropParams);
      }
    };
    img.src = cropSourceUrl;
    return () => {
      cancelled = true;
    };
  }, [isCropOpen, cropSourceUrl]);

  useEffect(() => {
    if (!isCropOpen || !cropImageRef.current || !cropCanvasRef.current) return;
    drawPassportCropToCanvas(cropCanvasRef.current, cropImageRef.current, cropParams);
  }, [isCropOpen, cropParams]);

  const handleCanvasPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      originOffsetX: cropParams.offsetX,
      originOffsetY: cropParams.offsetY,
    };
  };

  const handleCanvasPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!dragStateRef.current.active) return;
    const dx = (e.clientX - dragStateRef.current.startX) / 100;
    const dy = (e.clientY - dragStateRef.current.startY) / 120;
    setCropParams((prev) => ({
      ...prev,
      offsetX: Math.max(-1, Math.min(1, dragStateRef.current.originOffsetX + dx)),
      offsetY: Math.max(-1, Math.min(1, dragStateRef.current.originOffsetY + dy)),
    }));
  };

  const handleCanvasPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (dragStateRef.current.active) {
      dragStateRef.current.active = false;
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleApplyCrop = async () => {
    if (!cropSourceUrl || isApplyingCrop) return;
    setIsApplyingCrop(true);
    try {
      const cropped = await exportCroppedPassportPhoto(cropSourceUrl, cropParams);
      onChange({
        ...value,
        fileName: value.fileName || 'passport-photo.jpg',
        fileSizeFormatted: formatPhotoFileSize(cropped.sizeBytes),
        previewUrl: cropped.dataUrl,
        width: cropped.width,
        height: cropped.height,
        status: 'Pending',
      });
      setIsCropOpen(false);
    } catch {
      reportError('Could not crop photograph. Please try again.');
    } finally {
      setIsApplyingCrop(false);
    }
  };

  const hasPhoto = Boolean(value.previewUrl);

  return (
    <div className="reg-photo-container">
      {localError && (
        <Alert variant="danger">
          <Inline justify="between" align="center">
            <span>{localError}</span>
            <Button type="button" variant="ghost" size="sm" onClick={() => reportError(null)}>
              ✕
            </Button>
          </Inline>
        </Alert>
      )}

      <div className="reg-photo-compact">
        <div className="reg-photo-frame-wrap">
          {hasPhoto ? (
            <div className="reg-photo-frame reg-photo-frame--filled">
              <img
                src={value.previewUrl}
                alt="Employee passport-size photograph"
                className="reg-photo-img"
              />
              <span className="reg-photo-ratio-tag">
                {value.width && value.height
                  ? `${value.width} × ${value.height} px`
                  : `${PASSPORT_PHOTO_RECOMMENDED_WIDTH} × ${PASSPORT_PHOTO_RECOMMENDED_HEIGHT} px`}
              </span>
            </div>
          ) : (
            <button
              type="button"
              className="reg-photo-frame reg-photo-frame--empty"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Choose passport-size photograph"
            >
              <span className="reg-photo-placeholder-icon">
                <BezentIcon name="employees" size={28} />
              </span>
              <span className="reg-photo-placeholder-title">Passport Photo</span>
              <span className="reg-photo-placeholder-sub">7:9</span>
            </button>
          )}
        </div>

        <div className="reg-photo-controls">
          <input
            ref={fileInputRef}
            type="file"
            hidden
            accept=".jpg,.jpeg,.png,image/jpeg,image/png"
            onChange={(e) => {
              void handleFileChange(e.target.files?.[0]);
            }}
          />

          <div className="reg-photo-actions">
            {!hasPhoto ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
              >
                Choose Photo
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setIsPreviewOpen(true)}
                >
                  Preview
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={openCropModal}>
                  Crop &amp; Reposition
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Replace
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={handleRemove}>
                  Remove
                </Button>
              </>
            )}
          </div>

          <div className="reg-photo-constraints">
            <span>Accepted Formats: JPG, JPEG, PNG</span>
            <span>File Size: 20 KB – 200 KB</span>
          </div>

          {hasPhoto && (
            <div className="reg-photo-meta">
              <Badge variant="success" size="sm">
                Uploaded
              </Badge>
              <span className="reg-photo-filename">
                {value.fileName || 'passport-photo.jpg'}
                {value.fileSizeFormatted ? ` · ${value.fileSizeFormatted}` : ''}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Full-Size Preview Modal */}
      <Modal
        isOpen={isPreviewOpen}
        onClose={() => setIsPreviewOpen(false)}
        title="Passport-Size Photograph Preview"
        size="sm"
        footer={
          <Inline justify="end" gap="sm">
            <Button type="button" variant="secondary" onClick={openCropModal}>
              Crop &amp; Reposition
            </Button>
            <Button type="button" variant="primary" onClick={() => setIsPreviewOpen(false)}>
              Close
            </Button>
          </Inline>
        }
      >
        <Stack gap="md" align="center">
          <div className="reg-photo-modal-frame">
            {value.previewUrl && (
              <img
                src={value.previewUrl}
                alt="Full passport photograph preview"
                className="reg-photo-img"
              />
            )}
          </div>
          <div className="reg-photo-meta">
            <span className="reg-photo-filename">
              {value.fileName || 'passport-photo.jpg'}
              {value.fileSizeFormatted ? ` · ${value.fileSizeFormatted}` : ''}
              {value.width && value.height ? ` · ${value.width} × ${value.height} px` : ''}
            </span>
          </div>
        </Stack>
      </Modal>

      {/* 7:9 Crop & Reposition Modal */}
      <Modal
        isOpen={isCropOpen}
        onClose={() => setIsCropOpen(false)}
        title="Crop & Reposition Photograph (7:9)"
        size="sm"
        footer={
          <Inline justify="between" align="center">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setCropParams({ zoom: 1, offsetX: 0, offsetY: 0 })}
            >
              Reset
            </Button>
            <Inline gap="sm">
              <Button type="button" variant="secondary" onClick={() => setIsCropOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={isApplyingCrop}
                onClick={() => {
                  void handleApplyCrop();
                }}
              >
                {isApplyingCrop ? 'Applying…' : 'Apply Crop'}
              </Button>
            </Inline>
          </Inline>
        }
      >
        <Stack gap="md" align="center">
          <p className="reg-photo-crop-hint">
            Drag inside the frame to reposition and adjust zoom. Output is saved at 350 × 450 px
            (7:9).
          </p>
          <div className="reg-photo-crop-viewport">
            <canvas
              ref={cropCanvasRef}
              className="reg-photo-crop-canvas"
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerCancel={handleCanvasPointerUp}
            />
          </div>
          <div className="reg-photo-zoom-row">
            <label htmlFor="passport-photo-zoom" className="reg-photo-zoom-label">
              Zoom ({cropParams.zoom.toFixed(1)}×)
            </label>
            <input
              id="passport-photo-zoom"
              type="range"
              min="1"
              max="2.5"
              step="0.05"
              value={cropParams.zoom}
              onChange={(e) =>
                setCropParams((prev) => ({ ...prev, zoom: parseFloat(e.target.value) }))
              }
              className="reg-photo-zoom-slider"
            />
          </div>
        </Stack>
      </Modal>
    </div>
  );
}
