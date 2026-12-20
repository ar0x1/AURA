// Anime Landing Page Logic (Smooth Overlay Transition & Character Selection)
(function() {
  function initLanding() {
    const landingOverlay = document.getElementById('landingOverlay');
    const enterBtn = document.getElementById('landingEnterBtn');
    const skipBtn = document.getElementById('landingSkipBtn');
    const sakuraContainer = document.getElementById('landingSakuraContainer');

    // The minimal skin has no drifting decoration: the landing is still, and
    // the character art is the only thing that draws the eye.

    function hideLanding() {
      if (landingOverlay) {
        landingOverlay.classList.add('hidden');
        sessionStorage.setItem('waifuai_landing_entered', 'true');
      }
    }

    if (enterBtn) {
      enterBtn.addEventListener('click', function() {
        hideLanding();
      });
    }

    if (skipBtn) {
      skipBtn.addEventListener('click', function() {
        hideLanding();
      });
    }

    const MODEL_ALIASES = {
      haru: 'Elara',
      hiyori: 'Vyra',
      mao: 'Kuro',
      senko: 'Nyx'
    };

    const findModel = (queryName) => {
      if (!queryName || !window.availableModels) return null;
      const clean = queryName.trim().toLowerCase();
      const aliased = (MODEL_ALIASES[clean] || clean).toLowerCase();
      return window.availableModels.find(
        m => m.name.toLowerCase() === aliased || m.name.toLowerCase() === clean
      ) || null;
    };

    function updateLandingLockBadges() {
      document.querySelectorAll('.landing-character-card').forEach(card => {
        const charName = card.getAttribute('data-character');
        const isUnlocked = typeof window.isModelUnlockedByName === 'function' ? window.isModelUnlockedByName(charName) : (charName === 'Vyra');
        
        let lockBadge = card.querySelector('.landing-character-lock');
        if (!isUnlocked) {
          card.classList.add('locked');
          if (!lockBadge) {
            lockBadge = document.createElement('div');
            lockBadge.className = 'landing-character-lock';
            lockBadge.innerHTML = 'Locked';
            card.appendChild(lockBadge);
          }
        } else {
          card.classList.remove('locked');
          if (lockBadge) lockBadge.remove();
        }
      });
    }

    updateLandingLockBadges();
    window.updateLandingLockBadges = updateLandingLockBadges;

    // Bind character roster cards
    document.querySelectorAll('.landing-character-card').forEach(card => {
      card.addEventListener('click', function() {
        const charName = this.getAttribute('data-character');
        const matched = findModel(charName);

        if (typeof window.handleModelClickToggle === 'function') {
          const res = window.handleModelClickToggle(
            charName,
            () => {
              updateLandingLockBadges();
              if (typeof renderGrid === 'function') renderGrid();
              if (typeof populateModelSelector === 'function') populateModelSelector();
              if (matched && typeof window.changeModel === 'function') {
                window.changeModel(matched.url, matched.name);
              }
              hideLanding();
            },
            () => {
              updateLandingLockBadges();
              if (typeof renderGrid === 'function') renderGrid();
              if (typeof populateModelSelector === 'function') populateModelSelector();
            }
          );

          if (res === 'locking_progress' || res === 'relocked') {
            return; // Stay on landing page, toast message displayed
          }
        }

        if (matched && typeof window.changeModel === 'function') {
          window.changeModel(matched.url, matched.name);
        }
        hideLanding();
      });
    });

    // Keep the in-app overlay hidden by default (since root /index.html is the main landing page)
    if (landingOverlay) {
      landingOverlay.classList.add('hidden');
    }

    // Expose global function to re-open landing overlay from settings if desired
    window.openLandingPage = function() {
      if (landingOverlay) {
        updateLandingLockBadges();
        landingOverlay.classList.remove('hidden');
      }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initLanding);
  } else {
    initLanding();
  }
})();
