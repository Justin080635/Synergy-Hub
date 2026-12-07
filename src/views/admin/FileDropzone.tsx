import React, { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, FileUp, UploadCloud } from 'lucide-react';
import { ProgressBar } from '../../components/ui';

interface FileDropzoneProps {
  id: string;
  label: string;
  helperText: string;
  accept: string;
  busy: boolean;
  progress: number;
  errorMessage: string | null;
  successMessage: string | null;
  onSelectFile: (file: File) => void;
}

export function FileDropzone({
  id,
  label,
  helperText,
  accept,
  busy,
  progress,
  errorMessage,
  successMessage,
  onSelectFile,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0 || busy) return;
    onSelectFile(files[0]);
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={`relative rounded-2xl border-2 border-dashed p-6 text-center transition-all duration-200 ${
          dragging
            ? 'border-[#FFC20E] bg-[#FFF4CC]/55'
            : 'border-[#0A0A0A]/15 bg-[#FAFAF7] hover:border-[#0A0A0A]/35'
        } ${busy ? 'opacity-80 pointer-events-none' : ''}`}
      >
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={accept}
          disabled={busy}
          onChange={(e) => handleFiles(e.target.files)}
          className="sr-only"
        />

        <div className="mx-auto w-12 h-12 rounded-full bg-[#FFF4CC] text-[#0A0A0A] flex items-center justify-center mb-3">
          {busy ? (
            <FileUp className="w-5 h-5 animate-bounce" aria-hidden="true" />
          ) : (
            <UploadCloud className="w-5 h-5" aria-hidden="true" />
          )}
        </div>

        <p className="text-sm font-extrabold text-[#0A0A0A]">{label}</p>
        <p className="text-xs text-[#5C5C5C] mt-1">{helperText}</p>

        <div className="mt-4">
          <label
            htmlFor={id}
            className="inline-flex items-center justify-center min-h-[44px] px-5 py-2 rounded-full bg-[#0A0A0A] text-white text-sm font-bold cursor-pointer hover:bg-[#222222] transition-all active:scale-[0.97] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#FFC20E]"
          >
            {busy ? 'Working on your file...' : 'Choose a file'}
          </label>
        </div>

        {busy && (
          <div className="mt-4 max-w-xs mx-auto space-y-1.5">
            <ProgressBar
              value={progress}
              ariaLabel="File upload and parsing progress"
              height="sm"
            />
            <p className="text-[11px] font-mono font-semibold text-[#5C5C5C] tabular-nums">
              {progress < 40
                ? 'Reading file...'
                : progress < 90
                  ? 'Extracting details...'
                  : 'Almost ready...'}{' '}
              {progress}%
            </p>
          </div>
        )}
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl bg-[#FEF2F2] border border-[#DC2626]/20 px-4 py-3 flex items-start gap-2.5 text-xs text-[#991B1B]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" aria-hidden="true" />
          <p className="leading-relaxed font-medium">{errorMessage}</p>
        </div>
      )}

      {successMessage && !errorMessage && (
        <div
          role="status"
          className="rounded-xl bg-[#DCFCE7] border border-[#16A34A]/20 px-4 py-3 flex items-start gap-2.5 text-xs text-[#14532D]"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#16A34A]" aria-hidden="true" />
          <p className="leading-relaxed font-medium">{successMessage}</p>
        </div>
      )}
    </div>
  );
}
