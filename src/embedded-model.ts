export interface EmbeddedModelAsset {
  bytes: number;
  chunks: string[];
}

interface DecodedChunk {
  element: HTMLElement;
  offset: number;
  bytes: number;
}

function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException('The model load was aborted.', 'AbortError');
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  const blockSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += blockSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + blockSize, bytes.length)));
  }
  return btoa(binary);
}

function decodeChunk(id: string, target: Uint8Array, offset: number): DecodedChunk {
  const element = document.getElementById(id);
  if (!element) throw new Error('Embedded scene model data is missing. Reopen the original standalone file.');
  const binary = atob(element.textContent ?? '');
  if (!binary.length || offset + binary.length > target.length) throw new Error('Embedded scene model length differs from its manifest.');
  for (let index = 0; index < binary.length; index++) target[offset + index] = binary.charCodeAt(index);
  // Drop the encoded copy as soon as this bounded chunk has been decoded.
  element.textContent = '';
  return { element, offset, bytes: binary.length };
}

export async function downloadEmbeddedModel(
  asset: EmbeddedModelAsset,
  signal: AbortSignal | undefined,
  progress: (received: number, total: number) => void,
): Promise<ArrayBuffer> {
  if (!asset || !Number.isSafeInteger(asset.bytes) || asset.bytes <= 0 || asset.bytes > 2 ** 31 || !Array.isArray(asset.chunks) || !asset.chunks.length || asset.chunks.some(id => typeof id !== 'string' || !/^conclave-model-[0-9]+-[0-9]+$/.test(id))) {
    throw new Error('Invalid embedded scene model metadata.');
  }
  if (signal?.aborted) throw abortReason(signal);

  const target = new Uint8Array(asset.bytes);
  const decoded: DecodedChunk[] = [];
  let received = 0;
  let complete = false;
  progress(0, asset.bytes);
  try {
    for (const id of asset.chunks) {
      if (signal?.aborted) throw abortReason(signal);
      const chunk = decodeChunk(id, target, received);
      decoded.push(chunk);
      received += chunk.bytes;
      progress(received, asset.bytes);
      // Yield between chunks so pagehide and other abort events can run.
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    if (received !== asset.bytes) throw new Error('Embedded scene model length differs from its manifest.');
    if (signal?.aborted) throw abortReason(signal);
    for (const chunk of decoded) chunk.element.remove();
    complete = true;
    return target.buffer;
  } finally {
    if (!complete) {
      // An aborted or failed read remains retryable: restore consumed chunks
      // from the partial buffer before it is released.
      for (const chunk of decoded) chunk.element.textContent = encodeBase64(target.subarray(chunk.offset, chunk.offset + chunk.bytes));
    }
  }
}
