import React, { useState } from 'react';
import { Image as ImageIcon, Upload } from 'lucide-react';
import { compressImageBlob, compressImageUrl, type OptimizedImageResult } from '../services/imageOptimizer';
import { validateImageFile } from '../services/validation';

export interface IntakePreset {
  label: string;
  imageUrl: string;
  description: string;
}

export const SAMPLE_PRESETS: ReadonlyArray<IntakePreset> = [
  {
    label: 'Sony Headphones',
    imageUrl: '/src/assets/images/lost_headphones_sony_1796748384733.jpg',
    description:
      'Matte black Sony WH-1000XM5 over-ear wireless headphones left on a study table near the west window in Alder Commons Library 2F.',
  },
  {
    label: 'Waxed Canvas Backpack',
    imageUrl: '/src/assets/images/lost_backpack_canvas_1796748384788.jpg',
    description:
      'Charcoal gray waxed-canvas commuter backpack with brown leather bottom and brass D-ring clip on left shoulder strap.',
  },
  {
    label: 'Navy Laptop Sleeve',
    imageUrl: '/src/assets/images/found_laptop_sleeve_1796748386321.jpg',
    description:
      'Dark navy quilted sleeve with a crimson paracord zipper pull containing a silver 14-inch aluminum MacBook Pro.',
  },
];

export interface PhotoDropzoneProps {
  type: 'lost' | 'found';
  imagePreview: string;
  compressionSummary: string | null;
  onImageSelected: (result: OptimizedImageResult, presetDescription?: string) => void;
  onClearImage: () => void;
  onValidationError: (message: string) => void;
}

/**
 * Drag-and-drop photo uploader with automatic client-side canvas resizing/compression
 * before sending image bytes to extraction endpoints.
 */
export const PhotoDropzone: React.FC<PhotoDropzoneProps> = React.memo(
  ({
    type,
    imagePreview,
    compressionSummary,
    onImageSelected,
    onClearImage,
    onValidationError,
  }) => {
    const [dragOver, setDragOver] = useState(false);
    const [optimizing, setOptimizing] = useState(false);

    const processUploadedFile = async (file: File) => {
      const check = validateImageFile({ type: file.type, size: file.size });
      if (!check.valid && check.firstError) {
        onValidationError(check.firstError);
        return;
      }

      setOptimizing(true);
      try {
        const optimized = await compressImageBlob(file, {
          maxDimension: 1024,
          quality: 0.78,
        });
        onImageSelected(optimized);
      } catch {
        onValidationError('Could not process the selected image file.');
      } finally {
        setOptimizing(false);
      }
    };

    const handlePresetClick = async (preset: IntakePreset) => {
      setOptimizing(true);
      try {
        const optimized = await compressImageUrl(preset.imageUrl, {
          maxDimension: 1024,
          quality: 0.78,
        });
        if (optimized) {
          onImageSelected({ ...optimized, dataUrl: preset.imageUrl }, preset.description);
        } else {
          onImageSelected(
            {
              dataUrl: preset.imageUrl,
              base64: '',
              mimeType: 'image/jpeg',
              originalBytes: 0,
              optimizedBytes: 0,
              wasCompressed: false,
            },
            preset.description
          );
        }
      } finally {
        setOptimizing(false);
      }
    };

    return (
      <div>
        <div className="flex items-center justify-between mb-2">
          <label htmlFor="intake-photo-upload" className="text-xs font-semibold text-amber-200/90">
            Item Photograph{' '}
            {type === 'found'
              ? '(kept sealed from claimants until verified)'
              : '(optional for lost reports)'}
          </label>
          <span className="text-[11px] text-[#A89F91]">
            {optimizing ? 'Optimizing...' : 'PNG, JPG, WebP'}
          </span>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const file = e.dataTransfer.files?.[0];
            if (file) {
              void processUploadedFile(file);
            }
          }}
          className={`relative border-2 border-dashed rounded-xl p-5 transition-colors ${
            dragOver
              ? 'border-amber-400 bg-amber-500/10'
              : 'border-amber-500/25 bg-[#16161D]/80'
          }`}
        >
          {imagePreview ? (
            <div className="flex items-center gap-4">
              <img
                src={imagePreview}
                alt="Uploaded item preview"
                referrerPolicy="no-referrer"
                className="w-28 h-20 object-cover rounded-lg border border-amber-500/25 shrink-0"
              />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-[#F5F2EB] truncate">
                  Evidence photo attached
                </p>
                <p className="text-xs text-[#A89F91] mt-0.5">
                  {compressionSummary || 'Ready for attribute extraction'}
                </p>
                <button
                  type="button"
                  onClick={onClearImage}
                  className="mt-2 text-xs font-medium text-rose-400 hover:underline"
                >
                  Remove photo
                </button>
              </div>
            </div>
          ) : (
            <div className="text-center space-y-2">
              <Upload className="w-6 h-6 text-amber-400/70 mx-auto" aria-hidden="true" />
              <p className="text-sm text-[#E5DEC9]">
                Drag and drop an image here, or{' '}
                <label
                  htmlFor="intake-photo-upload"
                  className="text-amber-400 font-medium cursor-pointer hover:underline"
                >
                  browse files
                </label>
              </p>
              <input
                id="intake-photo-upload"
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void processUploadedFile(file);
                  }
                }}
                className="sr-only"
              />
            </div>
          )}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-[#A89F91]">Quick sample:</span>
          {SAMPLE_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => void handlePresetClick(preset)}
              className="text-xs font-medium text-amber-400 hover:text-amber-300 hover:underline flex items-center gap-1"
            >
              <ImageIcon className="w-3 h-3" aria-hidden="true" />
              <span>{preset.label}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }
);

PhotoDropzone.displayName = 'PhotoDropzone';
