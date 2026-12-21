import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { observeActiveSection } from '~/components/page-layout-program-settings/components/observe-active-section.helper';

describe('Active section tracking', () => {
  let triggerIntersections: (
    entries: { id: string; isIntersecting: boolean }[],
  ) => void;
  const disconnect = vi.fn();
  const observe = vi.fn();

  beforeEach(() => {
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe = observe;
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
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('should report the first intersecting section', () => {
    // Arrange
    const onActiveSectionChange = vi.fn();
    observeActiveSection({
      sectionIds: ['general', 'finance'],
      onActiveSectionChange,
    });

    // Act
    triggerIntersections([
      { id: 'finance', isIntersecting: true },
      { id: 'general', isIntersecting: true },
    ]);

    // Assert
    expect(onActiveSectionChange).toHaveBeenLastCalledWith('general');
  });

  it('should report the next section when the first one is no longer intersecting', () => {
    // Arrange
    const onActiveSectionChange = vi.fn();
    observeActiveSection({
      sectionIds: ['general', 'finance'],
      onActiveSectionChange,
    });
    triggerIntersections([
      { id: 'general', isIntersecting: true },
      { id: 'finance', isIntersecting: true },
    ]);

    // Act
    triggerIntersections([{ id: 'general', isIntersecting: false }]);

    // Assert
    expect(onActiveSectionChange).toHaveBeenLastCalledWith('finance');
  });

  it('should report the last section when scrolled to the bottom', () => {
    // Arrange
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(window.innerHeight * 4);
    const onActiveSectionChange = vi.fn();
    observeActiveSection({
      sectionIds: ['general', 'finance'],
      onActiveSectionChange,
    });

    // Act
    triggerIntersections([{ id: 'general', isIntersecting: true }]);

    // Assert
    expect(onActiveSectionChange).toHaveBeenLastCalledWith('finance');
  });

  it('should report the last section when scrolling to the bottom without intersection changes', () => {
    // Arrange
    const onActiveSectionChange = vi.fn();
    observeActiveSection({
      sectionIds: ['general', 'finance'],
      onActiveSectionChange,
    });
    triggerIntersections([
      { id: 'general', isIntersecting: true },
      { id: 'finance', isIntersecting: true },
    ]);
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(window.innerHeight * 4);

    // Act
    window.dispatchEvent(new Event('scroll'));

    // Assert
    expect(onActiveSectionChange).toHaveBeenLastCalledWith('finance');
  });

  it('should stop reporting on scroll after tracking is stopped', () => {
    // Arrange
    const onActiveSectionChange = vi.fn();
    const stopObserving = observeActiveSection({
      sectionIds: ['general'],
      onActiveSectionChange,
    });
    triggerIntersections([{ id: 'general', isIntersecting: true }]);
    onActiveSectionChange.mockClear();
    stopObserving();

    // Act
    window.dispatchEvent(new Event('scroll'));

    // Assert
    expect(onActiveSectionChange).not.toHaveBeenCalled();
  });

  it('should report the first section when the page is not scrollable', () => {
    // Arrange
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(
      window.innerHeight,
    );
    const onActiveSectionChange = vi.fn();
    observeActiveSection({
      sectionIds: ['general', 'finance'],
      onActiveSectionChange,
    });

    // Act
    triggerIntersections([
      { id: 'general', isIntersecting: true },
      { id: 'finance', isIntersecting: true },
    ]);

    // Assert
    expect(onActiveSectionChange).toHaveBeenLastCalledWith('general');
  });

  it('should observe existing sections and skip missing ones', () => {
    // Arrange
    document.body.innerHTML = '<section id="general"></section>';
    const generalSection = document.getElementById('general');

    // Act
    observeActiveSection({
      sectionIds: ['general', 'missing'],
      onActiveSectionChange: vi.fn(),
    });

    // Assert
    expect(observe.mock.calls).toEqual([[generalSection]]);
  });

  it('should stop observing when the returned function is called', () => {
    // Arrange
    const stopObserving = observeActiveSection({
      sectionIds: ['general'],
      onActiveSectionChange: vi.fn(),
    });

    // Act
    stopObserving();

    // Assert
    expect(disconnect).toHaveBeenCalled();
  });
});
