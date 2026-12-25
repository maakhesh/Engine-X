import { useState } from 'react';
import type { EngineViewConfig, EngineViewMode } from '../types/engine';
import {
  CategoryIllustration,
  type NavigationCategoryId,
} from './CategoryIllustration';

interface EngineNavProps {
  views: EngineViewConfig[];
  activeView: EngineViewMode;
  onSelectView: (mode: EngineViewMode) => void;
  onAirplaneSelect?: () => void;
}

interface CategoryItem {
  id: NavigationCategoryId;
  title: string;
  available: boolean;
}

const CATEGORIES: CategoryItem[] = [
  { id: 'airplane', title: 'AIRPLANE ENGINE', available: true },
  { id: 'car', title: 'CAR ENGINE', available: false },
  { id: 'anatomy', title: 'HUMAN ANATOMY', available: false },
];

export function EngineNav({
  views,
  activeView,
  onSelectView,
  onAirplaneSelect,
}: EngineNavProps) {
  const [isAirplaneExpanded, setIsAirplaneExpanded] = useState(false);
  const [selectedNotice, setSelectedNotice] = useState<NavigationCategoryId | null>(
    null,
  );

  const handleCategoryClick = (category: CategoryItem): void => {
    if (category.id === 'airplane') {
      setSelectedNotice(null);
      setIsAirplaneExpanded((prev) => !prev);
      onAirplaneSelect?.();
      return;
    }

    setSelectedNotice((prev) => (prev === category.id ? null : category.id));
  };

  return (
    <aside
      className="left-nav-rail"
      aria-label="3D module navigation"
      data-tour="left-nav"
    >
      {CATEGORIES.map((category) => {
        const isAirplane = category.id === 'airplane';
        const isTileActive = isAirplane
          ? isAirplaneExpanded || selectedNotice === null
          : selectedNotice === category.id;
        const showComingSoon = !category.available && selectedNotice === category.id;

        return (
          <div key={category.id} className="nav-tile-slot">
            <button
              type="button"
              data-tour={isAirplane ? 'airplane-tile' : undefined}
              className={
                isTileActive ? 'nav-tile nav-tile-active' : 'nav-tile'
              }
              aria-expanded={isAirplane ? isAirplaneExpanded : undefined}
              aria-controls={isAirplane ? 'engine-view-options' : undefined}
              onClick={() => handleCategoryClick(category)}
            >
              <div className="nav-tile-header">
                <span className="nav-tile-title">{category.title}</span>
                {showComingSoon ? (
                  <span className="nav-tile-badge">COMING SOON</span>
                ) : null}
              </div>

              <div className="nav-tile-visual">
                <CategoryIllustration category={category.id} />
              </div>
            </button>

            {isAirplane ? (
              <div
                id="engine-view-options"
                className={
                  isAirplaneExpanded
                    ? 'nav-submenu nav-submenu-open'
                    : 'nav-submenu'
                }
                aria-hidden={!isAirplaneExpanded}
              >
                <div
                  className="nav-submenu-inner"
                  role="group"
                  aria-label="Airplane engine view mode"
                >
                  {views.map((view) => {
                    const isActive = view.id === activeView;
                    return (
                      <button
                        key={view.id}
                        type="button"
                        data-tour={`view-${view.id}`}
                        tabIndex={isAirplaneExpanded ? 0 : -1}
                        className={
                          isActive
                            ? 'nav-sub-button nav-sub-button-active'
                            : 'nav-sub-button'
                        }
                        aria-pressed={isActive}
                        onClick={() => onSelectView(view.id)}
                      >
                        {view.label.toUpperCase()}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        );
      })}
    </aside>
  );
}
