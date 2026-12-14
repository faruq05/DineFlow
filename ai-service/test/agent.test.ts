import { describe, expect, it } from 'vitest';
import { systemPrompt } from '../src/agent.js';

const prompt = (message: string) => systemPrompt({ locale: 'en', restaurantName: 'Test Place', message });

describe('reply script', () => {
  it('follows the latest message, not the locale or earlier turns', () => {
    expect(prompt('কাচ্চির দাম কত?')).toContain('reply in Bangla script');
    expect(prompt('Biryani ache ki?')).toContain('Do not use Bangla script');
  });
});
