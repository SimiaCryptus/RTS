import { defineObservatoryRElement, serveEmbedFrame } from '@observatory/embed';

defineObservatoryRElement();

const root = document.getElementById('embed-root');
if (root) {
  serveEmbedFrame(root);
}
