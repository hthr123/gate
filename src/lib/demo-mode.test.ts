import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  DEMO_PREVIEW_HOSTNAME,
  isDemoPreviewEnabled,
} from './demo-mode.ts';

test('demo mode requires the explicit flag and exact preview hostname', () => {
  assert.equal(isDemoPreviewEnabled('true', DEMO_PREVIEW_HOSTNAME), true);
  assert.equal(isDemoPreviewEnabled('false', DEMO_PREVIEW_HOSTNAME), false);
  assert.equal(isDemoPreviewEnabled(undefined, DEMO_PREVIEW_HOSTNAME), false);
  assert.equal(isDemoPreviewEnabled('true', 'localhost'), false);
  assert.equal(isDemoPreviewEnabled('true', 'watchpost.example.com'), false);
  assert.equal(
    isDemoPreviewEnabled('true', 'watchpost-web-preview-preview.up.railway.app.attacker.example'),
    false
  );
});
