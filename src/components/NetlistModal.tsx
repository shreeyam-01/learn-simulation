import React, { useRef, useState } from 'react';
import { Check, Copy, Download, FileCode, FileJson, Upload, X } from 'lucide-react';
import { CircuitDocument } from '../types/circuit';
import { downloadTextFile } from '../engine/storage';

interface NetlistModalProps {
  circuit: CircuitDocument;
  spiceText: string;
  onImportJson: (doc: CircuitDocument) => void;
  onClose: () => void;
}

export const NetlistModal: React.FC<NetlistModalProps> = ({
  circuit,
  spiceText,
  onImportJson,
  onClose,
}) => {
  const [tab, setTab] = useState<'spice' | 'json'>('spice');
  const [copied, setCopied] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const jsonText = JSON.stringify(circuit, null, 2);
  const activeText = tab === 'spice' ? spiceText : jsonText;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownload = () => {
    const slug = (circuit.name || 'cmos-circuit').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    if (tab === 'spice') {
      downloadTextFile(`${slug}.cir`, spiceText, 'text/plain');
    } else {
      downloadTextFile(`${slug}.json`, jsonText, 'application/json');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as CircuitDocument;
        if (!parsed || !Array.isArray(parsed.components) || !Array.isArray(parsed.wires)) {
          throw new Error('Missing components or wires array.');
        }
        setImportError(null);
        onImportJson(parsed);
        onClose();
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'Invalid JSON circuit file.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-tabs">
            <button
              type="button"
              className={`modal-tab ${tab === 'spice' ? 'active' : ''}`}
              onClick={() => setTab('spice')}
            >
              <FileCode size={14} /> SPICE Netlist (.cir)
            </button>
            <button
              type="button"
              className={`modal-tab ${tab === 'json' ? 'active' : ''}`}
              onClick={() => setTab('json')}
            >
              <FileJson size={14} /> Circuit JSON
            </button>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close modal">
            <X size={16} />
          </button>
        </div>

        <p className="modal-note">
          Uses built-in generic <code>LEVEL=1</code> NMOS/PMOS models only — no external PDK or proprietary library dependencies.
        </p>

        <pre className="modal-code">{activeText}</pre>

        {importError && <div className="field-error" style={{ marginTop: 8 }}>{importError}</div>}

        <div className="modal-footer">
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={handleFileChange}
          />
          <button
            type="button"
            className="action-btn"
            onClick={() => fileRef.current?.click()}
          >
            <Upload size={14} /> Import JSON
          </button>
          <div className="modal-footer-right">
            <button type="button" className="action-btn" onClick={handleCopy}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button type="button" className="action-btn primary" onClick={handleDownload}>
              <Download size={14} /> Download {tab === 'spice' ? '.cir' : '.json'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
