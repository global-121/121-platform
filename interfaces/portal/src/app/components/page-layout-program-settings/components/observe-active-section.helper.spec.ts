import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { observeActiveSection } from '~/components/page-layout-program-settings/components/observe-active-section.helper';

describe('observeActiveSection', () => {
  let triggerIntersections: (
    entries: { id: string; isIntersecting: boolean }[],
  ) => void;
  const disconnect = vi.fn();

  beforeEach(() => {
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe = vi.fn();
        disconnect = disconnect;
        constructor(handleEntries: (entries: unknown[]) => void) {
          triggerIntersections = (entries) => {
            handleEntries(
              entries.map(({ id, isIntersecting }) => ({
                target: { id },
                isIntersecting,
              })),
            );
          };
        }
      },
    );
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(0);
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(
      window.innerHeight * 5,
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('should report the first intersecting section', () => {
    const onActiveSectionChange = vi.fn();
    observeActiveSection({
      sectionIds: ['general', 'finance'],
      onActiveSectionChange,
    });

    triggerIntersections([
      { id: 'finance', isIntersecting: true },
      { id: 'general', isIntersecting: true },
    ]);

    expect(onActiveSectionChange).toHaveBeenLastCalledWith('general');

    triggerIntersections([{ id: 'general', isIntersecting: false }]);

    expect(onActiveSectionChange).toHaveBeenLastCalledWith('finance');
  });

  it('should report the last section when scrolled to the bottom', () => {
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(window.innerHeight * 4);
    const onActiveSectionChange = vi.fn();
    observeActiveSection({
      sectionIds: ['general', 'finance'],
      onActiveSectionChange,
    });

    triggerIntersections([{ id: 'general', isIntersecting: true }]);

    expect(onActiveSectionChange).toHaveBeenLastCalledWith('finance');
  });

  it('should report the first section when the page is not scrollable', () => {
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(
      window.innerHeight,
    );
    const onActiveSectionChange = vi.fn();
    observeActiveSection({
      sectionIds: ['general', 'finance'],
      onActiveSectionChange,
    });

    triggerIntersections([
      { id: 'general', isIntersecting: true },
      { id: 'finance', isIntersecting: true },
    ]);

    expect(onActiveSectionChange).toHaveBeenLastCalledWith('general');
  });

  it('should stop observing when the returned function is called', () => {
    const stopObserving = observeActiveSection({
      sectionIds: ['general'],
      onActiveSectionChange: vi.fn(),
    });

    stopObserving();

    expect(disconnect).toHaveBeenCalled();
  });
});
