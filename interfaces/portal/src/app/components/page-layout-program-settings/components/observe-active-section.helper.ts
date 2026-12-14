export const observeActiveSection = ({
  sectionIds,
  onActiveSectionChange,
}: {
  sectionIds: string[];
  onActiveSectionChange: (sectionId: string) => void;
}): (() => void) => {
  const intersectingSectionIds = new Set<string>();

  const reportActiveSection = () => {
    const activeSectionId = isScrolledToBottom()
      ? sectionIds.at(-1)
      : sectionIds.find((id) => intersectingSectionIds.has(id));

    if (activeSectionId) {
      onActiveSectionChange(activeSectionId);
    }
  };

  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) {
        intersectingSectionIds.add(target.id);
      } else {
        intersectingSectionIds.delete(target.id);
      }
    }

    reportActiveSection();
  });

  for (const sectionId of sectionIds) {
    const element = document.getElementById(sectionId);
    if (element) {
      observer.observe(element);
    }
  }

  // Intersections may not change while scrolling to the bottom of a tall viewport
  window.addEventListener('scroll', reportActiveSection, { passive: true });

  return () => {
    observer.disconnect();
    window.removeEventListener('scroll', reportActiveSection);
  };
};

const isScrolledToBottom = () => {
  const pageHeight = document.documentElement.scrollHeight;
  const isScrollable = pageHeight > window.innerHeight;
  return isScrollable && window.innerHeight + window.scrollY >= pageHeight - 1;
};
