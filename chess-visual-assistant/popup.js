/**
 * Chess Visual Assistant - Diagnostic & Controls Popup Controller (Phase 3)
 */

document.addEventListener('DOMContentLoaded', () => {
  // Elements - Controls
  const toggleMaster = document.getElementById('toggle-master');
  const toggleCheck = document.getElementById('toggle-check');
  const toggleLastMove = document.getElementById('toggle-last-move');
  const toggleResponses = document.getElementById('toggle-responses');
  const extensionBadge = document.getElementById('extension-badge');

  // Elements - Fair Play Banner
  const fairPlayBanner = document.getElementById('fair-play-banner');
  const bannerTitle = document.getElementById('banner-title');
  const bannerDesc = document.getElementById('banner-desc');

  // Elements - Status Grid
  const elPageStatus = document.getElementById('page-status');
  const elBoardStatus = document.getElementById('board-status');
  const elBoardBounds = document.getElementById('board-bounds');
  const elBoardOrientation = document.getElementById('board-orientation');
  const elCheckState = document.getElementById('check-state');
  const elLastMoveStatus = document.getElementById('last-move-status');

  // Elements - Findings & Errors
  const elFindingRep = document.getElementById('finding-representation');
  const elErrorList = document.getElementById('error-list');
  const elTimestamp = document.getElementById('timestamp');
  const btnRedetect = document.getElementById('btn-redetect');
  const findingsToggle = document.getElementById('findings-toggle');
  const findingsContent = document.getElementById('findings-content');
  const toggleIcon = findingsToggle.querySelector('.toggle-icon');

  const DEFAULT_SETTINGS = {
    enabled: true,
    showCheck: true,
    showLastMove: true,
    showResponses: true
  };

  let currentSettings = Object.assign({}, DEFAULT_SETTINGS);

  // Toggle collapsible findings section
  findingsToggle.addEventListener('click', () => {
    const isCollapsed = findingsContent.classList.toggle('collapsed');
    toggleIcon.style.transform = isCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)';
  });

  /**
   * Load persisted settings from Chrome extension storage
   */
  function loadSettings() {
    const storage = (typeof chrome !== 'undefined' && chrome.storage && (chrome.storage.sync || chrome.storage.local))
      ? (chrome.storage.sync || chrome.storage.local)
      : null;

    if (!storage) {
      applySettingsToUI(DEFAULT_SETTINGS);
      return;
    }

    storage.get(['cva_settings'], (result) => {
      if (result && result.cva_settings) {
        currentSettings = Object.assign({}, DEFAULT_SETTINGS, result.cva_settings);
      } else {
        currentSettings = Object.assign({}, DEFAULT_SETTINGS);
      }
      applySettingsToUI(currentSettings);
    });
  }

  /**
   * Sync settings state with checkbox controls in popup UI
   * @param {Object} s
   */
  function applySettingsToUI(s) {
    toggleMaster.checked = !!s.enabled;
    toggleCheck.checked = !!s.showCheck;
    toggleLastMove.checked = !!s.showLastMove;
    toggleResponses.checked = !!s.showResponses;

    // Sub-controls disabled when master switch is off
    const subDisabled = !s.enabled;
    toggleCheck.disabled = subDisabled;
    toggleLastMove.disabled = subDisabled;
    toggleResponses.disabled = subDisabled;

    if (s.enabled) {
      extensionBadge.textContent = 'Active';
      extensionBadge.className = 'badge badge-success';
    } else {
      extensionBadge.textContent = 'Disabled';
      extensionBadge.className = 'badge badge-muted';
    }
  }

  /**
   * Save updated settings to Chrome storage and broadcast to content script
   */
  async function persistAndBroadcastSettings() {
    currentSettings = {
      enabled: toggleMaster.checked,
      showCheck: toggleCheck.checked,
      showLastMove: toggleLastMove.checked,
      showResponses: toggleResponses.checked
    };

    applySettingsToUI(currentSettings);

    const storage = (typeof chrome !== 'undefined' && chrome.storage && (chrome.storage.sync || chrome.storage.local))
      ? (chrome.storage.sync || chrome.storage.local)
      : null;

    if (storage) {
      storage.set({ cva_settings: currentSettings });
    }

    // Send update message to active tab
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab && tab.id) {
        chrome.tabs.sendMessage(tab.id, {
          action: 'UPDATE_SETTINGS',
          settings: currentSettings
        }, (response) => {
          if (chrome.runtime.lastError) {
            // Tab may not have content script running yet
            return;
          }
          if (response && response.report) {
            displayReport(response.report);
          }
        });
      }
    } catch (_) {}
  }

  // Bind change listeners to setting toggles
  toggleMaster.addEventListener('change', persistAndBroadcastSettings);
  toggleCheck.addEventListener('change', persistAndBroadcastSettings);
  toggleLastMove.addEventListener('change', persistAndBroadcastSettings);
  toggleResponses.addEventListener('change', persistAndBroadcastSettings);

  /**
   * Render diagnostic report to popup DOM
   * @param {Object} report
   */
  function displayReport(report) {
    elTimestamp.textContent = `Scanned at ${new Date(report.timestamp || Date.now()).toLocaleTimeString()}`;

    // 1. Page status
    if (report.isChessCom) {
      elPageStatus.textContent = 'Detected (chess.com)';
      elPageStatus.className = 'status-value status-success';
    } else {
      elPageStatus.textContent = 'Not Chess.com';
      elPageStatus.className = 'status-value status-error';
    }

    // 2. Board status
    if (report.boardDetected) {
      const tag = report.boardTag || 'board';
      const idStr = report.boardId ? `#${report.boardId}` : '';
      elBoardStatus.textContent = `<${tag}${idStr}>`;
      elBoardStatus.className = 'status-value status-success';
    } else {
      elBoardStatus.textContent = 'Not Detected';
      elBoardStatus.className = 'status-value status-error';
    }

    // 3. Board bounds
    if (report.bounds && report.bounds.isVisible) {
      elBoardBounds.textContent = `${report.bounds.width} × ${report.bounds.height} px`;
      elBoardBounds.className = 'status-value status-success';
    } else {
      elBoardBounds.textContent = report.boardDetected ? '0 × 0 px (Hidden)' : 'N/A';
      elBoardBounds.className = 'status-value status-muted';
    }

    // 4. Orientation
    if (report.orientation === 'black') {
      elBoardOrientation.textContent = 'Black Perspective (.flipped)';
      elBoardOrientation.className = 'status-value status-success';
    } else if (report.orientation === 'white') {
      elBoardOrientation.textContent = 'White Perspective (Standard)';
      elBoardOrientation.className = 'status-value status-success';
    } else {
      elBoardOrientation.textContent = 'Unknown';
      elBoardOrientation.className = 'status-value status-muted';
    }

    // 5. Position & Check State
    const pos = report.position;
    if (pos && pos.readOk) {
      if (pos.checkmate) {
        elCheckState.textContent = 'Checkmate!';
        elCheckState.className = 'status-value status-error';
      } else if (pos.stalemate) {
        elCheckState.textContent = 'Stalemate';
        elCheckState.className = 'status-value status-pending';
      } else if (pos.whiteInCheck) {
        elCheckState.textContent = `White in Check (${pos.checkSquare || 'K'})`;
        elCheckState.className = 'status-value status-error';
      } else if (pos.blackInCheck) {
        elCheckState.textContent = `Black in Check (${pos.checkSquare || 'k'})`;
        elCheckState.className = 'status-value status-error';
      } else {
        elCheckState.textContent = 'Quiet (No Check)';
        elCheckState.className = 'status-value status-success';
      }
    } else {
      elCheckState.textContent = pos && pos.reason ? 'Read Issue' : '—';
      elCheckState.className = 'status-value status-muted';
    }

    // 6. Last Move
    const lm = report.lastMove;
    if (lm && lm.from && lm.to) {
      elLastMoveStatus.textContent = `${lm.from} → ${lm.to}${lm.san ? ' (' + lm.san + ')' : ''}`;
      elLastMoveStatus.className = 'status-value status-success';
    } else {
      elLastMoveStatus.textContent = 'None detected yet';
      elLastMoveStatus.className = 'status-value status-muted';
    }

    // 7. Mode & Fair Play Banner
    const mode = report.mode;
    if (mode) {
      if (mode.allowAssistance) {
        fairPlayBanner.className = 'fair-play-banner banner-allowed';
        bannerTitle.textContent = `${mode.mode.toUpperCase()} MODE — Visual Assistance Active`;
        bannerDesc.textContent = mode.reason || 'Legal response overlays enabled in study context.';
      } else {
        fairPlayBanner.className = 'fair-play-banner banner-restricted';
        bannerTitle.textContent = `${mode.mode.toUpperCase()} — Fair Play Protection Active`;
        bannerDesc.textContent = mode.reason || 'Legal response assistance strictly suppressed during live play.';
      }
    } else {
      fairPlayBanner.className = 'fair-play-banner banner-neutral';
      bannerTitle.textContent = 'Evaluating Mode...';
      bannerDesc.textContent = 'Page context pending inspection.';
    }

    // 8. Findings & Representation
    const sq = report.squareInfo || {};
    elFindingRep.textContent = sq.representation || 'No representation data.';

    // 9. Error and Info logs
    elErrorList.innerHTML = '';
    const errors = report.errors || [];
    if (errors.length > 0) {
      errors.forEach((err) => {
        const item = document.createElement('div');
        item.className = 'error-item';
        item.textContent = `• ${err}`;
        elErrorList.appendChild(item);
      });
    }

    if (pos) {
      const lines = [`Position source: ${pos.source}`];
      if (!pos.readOk) {
        lines.push(`Read failed: ${pos.reason}`);
        (pos.samples || []).forEach((s) => lines.push(`  unrecognized class: "${s}"`));
      } else if (pos.valid === false) {
        lines.push(`Invalid position: ${(pos.errors || []).join(' ')}`);
      } else {
        lines.push(`Pieces: ${pos.pieceCount} | Placement: ${pos.placement}`);
        lines.push(`Side to move: ${pos.sideToMove} (${pos.sideToMoveSource})`);
        if (pos.checkers && pos.checkers.length) {
          lines.push(`Checking piece(s): ${pos.checkers.join(', ')}${pos.doubleCheck ? ' (DOUBLE CHECK)' : ''}`);
        }
        if (pos.responses) {
          lines.push(`King escapes: ${pos.responses.kingMoves.join(' ') || 'none'}`);
          lines.push(`Captures of checker: ${pos.responses.captures.join(' ') || 'none'}`);
          lines.push(`Blocks: ${pos.responses.blocks.join(' ') || 'none'}`);
        }
        (pos.warnings || []).forEach((w) => lines.push(`⚠ ${w}`));
      }
      lines.forEach((text) => {
        const item = document.createElement('div');
        item.className = 'info-item';
        item.textContent = text;
        elErrorList.appendChild(item);
      });
    }

    if (errors.length === 0 && (!pos || pos.valid !== false)) {
      const item = document.createElement('div');
      item.className = 'info-item';
      item.textContent = '✓ Board structure and visual overlay operational.';
      elErrorList.appendChild(item);
    }
  }

  /**
   * Request diagnostics from the active tab content script
   */
  async function fetchDiagnostics() {
    btnRedetect.disabled = true;
    elTimestamp.textContent = 'Querying page...';

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.url) {
        displayReport({
          extensionLoaded: true,
          isChessCom: false,
          boardDetected: false,
          errors: ['Could not determine active tab URL.'],
          timestamp: Date.now()
        });
        return;
      }

      const isChess = tab.url.includes('chess.com');
      if (!isChess) {
        displayReport({
          extensionLoaded: true,
          isChessCom: false,
          boardDetected: false,
          errors: ['Active tab is not Chess.com. Navigate to https://www.chess.com/analysis to test.'],
          timestamp: Date.now()
        });
        return;
      }

      chrome.tabs.sendMessage(tab.id, { action: 'GET_DIAGNOSTICS' }, (response) => {
        if (chrome.runtime.lastError) {
          displayReport({
            extensionLoaded: true,
            isChessCom: true,
            boardDetected: false,
            errors: [
              'Content script not responding.',
              'If this tab was already open when the extension was reloaded, please refresh the page.'
            ],
            timestamp: Date.now()
          });
          return;
        }

        if (response && response.success && response.report) {
          displayReport(response.report);
          if (response.report.settings) {
            currentSettings = Object.assign({}, currentSettings, response.report.settings);
            applySettingsToUI(currentSettings);
          }
        }
      });
    } catch (err) {
      displayReport({
        extensionLoaded: true,
        isChessCom: false,
        boardDetected: false,
        errors: [`Diagnostic error: ${err.message}`],
        timestamp: Date.now()
      });
    } finally {
      setTimeout(() => {
        btnRedetect.disabled = false;
      }, 300);
    }
  }

  btnRedetect.addEventListener('click', fetchDiagnostics);

  // Initialize
  loadSettings();
  fetchDiagnostics();
});
