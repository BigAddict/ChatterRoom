import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MAX_LENGTH,
  MessageInput,
  canSendMessage,
  shouldSubmitOnKeyDown,
} from '../src/components/MessageInput';

describe('MessageInput', () => {
  it('renders a textarea, send button (disabled when empty), lock icon, and character counter', () => {
    const html = renderToStaticMarkup(
      React.createElement(MessageInput, { onSend: () => {} }),
    );

    expect(html).toContain('<textarea');
    expect(html).toContain('🔒');
    expect(html).toContain(`0/${DEFAULT_MAX_LENGTH}`);
    expect(html).toContain('disabled=""');
    expect(html).toContain('>Send</button>');
  });

  it('shows initializing indicator when not encrypted', () => {
    const html = renderToStaticMarkup(
      React.createElement(MessageInput, { onSend: () => {}, isEncrypted: false }),
    );

    expect(html).toContain('⏳');
    expect(html).toContain('Encryption initializing');
  });

  it('submits on Enter, does not submit on Shift+Enter or IME composition', () => {
    expect(shouldSubmitOnKeyDown({ key: 'Enter', shiftKey: false })).toBe(true);
    expect(shouldSubmitOnKeyDown({ key: 'Enter', shiftKey: true })).toBe(false);
    expect(
      shouldSubmitOnKeyDown({ key: 'Enter', shiftKey: false, isComposing: true }),
    ).toBe(false);
    expect(shouldSubmitOnKeyDown({ key: 'a', shiftKey: false })).toBe(false);
  });

  it('validates message sendability against empty, disabled, and maxLength states', () => {
    expect(canSendMessage('', false, 100)).toBe(false);
    expect(canSendMessage('   \n\t  ', false, 100)).toBe(false);
    expect(canSendMessage('Hello', true, 100)).toBe(false);
    expect(canSendMessage('a'.repeat(101), false, 100)).toBe(false);
    expect(canSendMessage('Hello\nworld', false, 100)).toBe(true);
  });
});
