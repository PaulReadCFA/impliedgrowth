/**
 * Implied Growth Rate Calculator - Main Entry Point
 * CFA Institute - Vanilla JavaScript Implementation
 * 
 * This calculator demonstrates the Gordon Growth Model for calculating
 * implied growth rates from market pricing.
 * Built with accessibility (WCAG 2.1 AA) and maintainability in mind.
 */

import { state, setState, subscribe } from './modules/state.js';
import { calculateGrowthMetrics } from './modules/calculations.js';
import { 
  validateAllInputs, 
  validateField, 
  updateFieldError, 
  updateValidationSummary,
  hasErrors 
} from './modules/validation.js';
import { 
  $, 
  listen, 
  focusElement, 
  announceToScreenReader,
  debounce,
  clampNumericInputLength,
  NUMERIC_INPUT_MAX_CHARS
} from './modules/utils.js';
import { renderChart, shouldShowLabels, destroyChart } from './modules/chart.js';
import { renderTable } from './modules/table.js';
import { renderResults } from './modules/results.js';
import { renderDynamicEquation } from './modules/equation.js';
import { allFinite } from './validation-ui.js';
import {
  applyChartTableVisibility,
  updateToggleButtonStates,
  announceView,
  VIEW_ANNOUNCEMENTS,
  clearResultAnnouncement,
} from './view-toggle.js';

// =============================================================================
// INITIALIZATION
// =============================================================================

/**
 * Initialize the calculator when DOM is ready
 */
function init() {
  console.log('Implied Growth Calculator initializing...');
  
  // Set up input event listeners
  setupInputListeners();
  
  // Set up view toggle listeners
  setupViewToggle();
  
  // Set up skip link handlers
  setupSkipLinks();
  
  // Set up window resize listener for chart labels
  setupResizeListener();
  
  // Subscribe to state changes
  subscribe(handleStateChange);
  
  // Initial calculation
  updateCalculations();
  
  // Run self-tests
  runSelfTests();
  
  console.log('Implied Growth Calculator ready');
}

/**
 * Set up skip link handlers for accessibility
 */
function setupSkipLinks() {
  const skipToDataEntry = document.querySelector('a[href="#data-entry"]');
  const skipToTableBtn = document.querySelector('a[href="#table-view-btn"]');
  
  if (skipToDataEntry) {
    listen(skipToDataEntry, 'click', (e) => {
      e.preventDefault();
      
      // Focus the first input field
      const firstInput = $('#market-price');
      if (firstInput) {
        firstInput.focus();
        // Scroll into view
        const dataEntry = $('#data-entry');
        if (dataEntry) {
          dataEntry.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    });
  }
  
  if (skipToTableBtn) {
    listen(skipToTableBtn, 'click', (e) => {
      e.preventDefault();
      
      // Switch to table view
      switchView('table');
      
      // Focus the table button
      const tableBtn = $('#table-view-btn');
      if (tableBtn) {
        tableBtn.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setTimeout(() => {
          tableBtn.focus();
        }, 100);
      }
    });
  }
}

// =============================================================================
// INPUT HANDLING
// =============================================================================

/**
 * Set up event listeners for input fields
 */
function setupInputListeners() {
  const inputs = [
    { id: 'market-price', field: 'marketPrice' },
    { id: 'current-dividend', field: 'currentDividend' },
    { id: 'required-return', field: 'requiredReturn' }
  ];
  
  inputs.forEach(({ id, field }) => {
    const input = $(`#${id}`);
    if (!input) return;
    
    // Update state on input change (debounced)
    const debouncedUpdate = debounce(() => {
      const value = parseFloat(input.value);
      
      // Validate field
      const error = validateField(field, value);
      updateFieldError(id, error);
      
      // Update state
      const errors = { ...state.errors };
      if (error) {
        errors[field] = error;
      } else {
        delete errors[field];
        // Also clear financial error - we'll revalidate below
        delete errors.financial;
      }
      
      setState({
        [field]: value,
        errors
      });
      
      // Update validation summary
      updateValidationSummary(errors);
      
      // Always try to recalculate if no field errors
      // This will revalidate financial logic with new values
      if (!hasErrors(errors)) {
        updateCalculations();
      } else {
        // Clear calculations if field errors exist
        setState({ growthCalculations: null });
    clearResultAnnouncement();
      }
    }, 300);
    
    const onInput = () => {
      clampNumericInputLength(input, NUMERIC_INPUT_MAX_CHARS);
      debouncedUpdate();
    };
    listen(input, 'input', onInput);
    listen(input, 'change', onInput);
  });
}

/**
 * Update growth calculations based on current state
 */
function updateCalculations() {
  const { marketPrice, currentDividend, requiredReturn, errors } = state;
  
  // Don't calculate if there are validation errors
  if (hasErrors(errors)) {
    setState({ growthCalculations: null });
    clearResultAnnouncement();
    return;
  }
  
  try {
    // Calculate growth metrics
    const calculations = calculateGrowthMetrics({
      marketPrice,
      currentDividend,
      requiredReturn
    });
    if (!allFinite(calculations.impliedGrowth)) {
      setState({ growthCalculations: null });
    clearResultAnnouncement();
      return;
    }
    
    // Validate financial logic
    const allErrors = validateAllInputs(state);
    
    if (hasErrors(allErrors)) {
      setState({ errors: allErrors, growthCalculations: null });
      updateValidationSummary(allErrors);
      return;
    }
    
    // Clear errors and update calculations
    setState({ 
      errors: {},  // Explicitly clear errors
      growthCalculations: calculations 
    });
    updateValidationSummary({});  // Explicitly hide error display
    
  } catch (error) {
    console.error('Calculation error:', error);
    setState({ growthCalculations: null });
    clearResultAnnouncement();
  }
}

// =============================================================================
// VIEW TOGGLE (CHART/TABLE)
// =============================================================================

/**
 * Set up chart/table view toggle with arrow key navigation
 */
function setupViewToggle() {
  const chartBtn = $('#chart-view-btn');
  const tableBtn = $('#table-view-btn');
  
  if (!chartBtn || !tableBtn) {
    console.error('Toggle buttons not found');
    return;
  }
  
  // Click handlers
  listen(chartBtn, 'click', () => {
    switchView('chart');
  });
  
  listen(tableBtn, 'click', () => {
    switchView('table');
  });
  
  // Keyboard handlers for Chart button
  listen(chartBtn, 'keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      // Arrow keys: move to table button and switch to table view
      tableBtn.focus();
      switchView('table');
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      // Enter/Space: activate chart view (this button's view)
      switchView('chart');
    }
  });
  
  // Keyboard handlers for Table button
  listen(tableBtn, 'keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      // Arrow keys: move to chart button and switch to chart view
      chartBtn.focus();
      switchView('chart');
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      // Enter/Space: activate table view (this button's view)
      switchView('table');
    }
  });
}

/**
 * Switch between chart and table views
 * @param {string} view - 'chart' or 'table'
 */
function switchView(view) {
  const chartBtn = $('#chart-view-btn');
  const tableBtn = $('#table-view-btn');
  const chartContainer = $('#chart-container');
  const tableContainer = $('#table-container');
  const legend = $('#chart-legend');
  
  const changed = state.viewMode !== view;
  setState({ viewMode: view });
  const forceTable = window.innerWidth < 768;
  updateToggleButtonStates({ chartBtn, tableBtn, showingChart: view === 'chart', forceTable });
  applyChartTableVisibility({
    chartEl: chartContainer,
    tableEl: tableContainer,
    canvas: $('#growth-chart'),
    showChart: view === 'chart',
  });
  const chartPointAnnouncement = $('#chart-point-announcement');
  if (chartPointAnnouncement) {
    if (view === 'chart') {
      chartPointAnnouncement.textContent = '';
      chartPointAnnouncement.removeAttribute('aria-hidden');
    } else {
      chartPointAnnouncement.setAttribute('aria-hidden', 'true');
      chartPointAnnouncement.textContent = '';
    }
  }

  if (view === 'chart') {
    if (legend) legend.style.display = 'flex';
  } else {
    if (legend) legend.style.display = 'none';
  }
  if (changed) announceView(VIEW_ANNOUNCEMENTS[view]);
}

// =============================================================================
// RENDERING
// =============================================================================

/**
 * Handle state changes and update UI
 * @param {Object} newState - Updated state
 */
function handleStateChange(newState) {
  const { growthCalculations, viewMode } = newState;
  
  if (!growthCalculations) {
    clearCalculatedViews();
    return;
  }
  
  // Update results section
  renderResults(growthCalculations, {
    marketPrice: newState.marketPrice,
    currentDividend: newState.currentDividend,
    requiredReturn: newState.requiredReturn
  });
  
  // Update dynamic equation
  renderDynamicEquation(growthCalculations, {
    marketPrice: newState.marketPrice,
    currentDividend: newState.currentDividend,
    requiredReturn: newState.requiredReturn
  });
  
  // Update chart if in chart view
  if (viewMode === 'chart') {
    const showLabels = shouldShowLabels();
    renderChart(
      growthCalculations.cashFlows, 
      showLabels, 
      growthCalculations.impliedGrowth
    );
  }
  
  // Always update table (even if hidden)
  renderTable(
    growthCalculations.cashFlows,
    growthCalculations.impliedGrowth
  );
}

function clearCalculatedViews() {
  destroyChart();
  const results = $('#results-content');
  if (results) results.innerHTML = '';
  const equation = $('#dynamic-equation');
  const solvedEquation = $('#dynamic-solved-equation');
  if (equation) equation.innerHTML = '';
  if (solvedEquation) solvedEquation.innerHTML = '';
  const summary = $('#equation-summary');
  if (summary) summary.textContent = '';
  const table = $('#cash-flow-table');
  if (table) table.innerHTML = '';
}

// =============================================================================
// WINDOW RESIZE HANDLING
// =============================================================================

/**
 * Set up window resize listener for responsive chart labels
 */
function setupResizeListener() {
  let resizeTimeout;
  
  listen(window, 'resize', () => {
    // Debounce resize events
    clearTimeout(resizeTimeout);
    resizeTimeout = setTimeout(() => {
      handleResponsiveView();
      
      if (state.viewMode === 'chart' && state.growthCalculations) {
        const showLabels = shouldShowLabels();
        renderChart(
          state.growthCalculations.cashFlows, 
          showLabels,
          state.growthCalculations.impliedGrowth
        );
      }
    }, 250);
  });
  
  // Initial check
  handleResponsiveView();
}

/**
 * Handle responsive view switching based on viewport width
 */
function handleResponsiveView() {
  const chartBtn = $('#chart-view-btn');
  const tableBtn = $('#table-view-btn');
  const helper = $('#chart-helper-text');
  const viewportWidth = window.innerWidth;
  
  // At very narrow widths (< 768px), force table view and disable chart button
  if (viewportWidth < 768) {
    if (state.viewMode === 'chart') {
      switchView('table');
    }
    
    if (chartBtn) {
      chartBtn.disabled = true;
      chartBtn.setAttribute('aria-disabled', 'true');
      chartBtn.setAttribute('aria-describedby', 'chart-helper-text');
      chartBtn.removeAttribute('title');
    }
    if (tableBtn) {
      tableBtn.disabled = false;
      tableBtn.removeAttribute('aria-disabled');
      tableBtn.removeAttribute('title');
    }
    if (helper) helper.style.display = 'block';
  } else {
    if (chartBtn) {
      chartBtn.disabled = false;
      chartBtn.removeAttribute('aria-disabled');
      chartBtn.removeAttribute('aria-describedby');
      chartBtn.removeAttribute('title');
    }
    if (tableBtn) {
      tableBtn.removeAttribute('title');
    }
    if (helper) helper.style.display = 'none';
  }
  updateToggleButtonStates({
    chartBtn,
    tableBtn,
    showingChart: state.viewMode === 'chart',
    forceTable: viewportWidth < 768,
  });
}

// =============================================================================
// SELF-TESTS
// =============================================================================

/**
 * Run self-tests to verify calculations
 */
function logSelfTest(name, passed, detail) {
  if (passed) console.log(`✓ ${name}`);
  else console.warn(`✗ ${name}${detail ? ': ' + detail : ''}`);
}

function runSelfTests() {
  console.log('Running self-tests...');

  const defaults = calculateGrowthMetrics({ marketPrice: 100, currentDividend: 5, requiredReturn: 7 });
  logSelfTest('Defaults → g ≈ 1.90%', Math.abs(defaults.impliedGrowth - 1.90) <= 0.1, `got ${defaults.impliedGrowth}`);
  logSelfTest('Valid outputs are finite', Number.isFinite(defaults.impliedGrowth));

  const higher = calculateGrowthMetrics({ marketPrice: 50, currentDividend: 2, requiredReturn: 10 });
  logSelfTest('Higher growth scenario ≈ 5.77%', Math.abs(higher.impliedGrowth - 5.77) <= 0.1, `got ${higher.impliedGrowth}`);

  const empty = validateAllInputs({ marketPrice: NaN, currentDividend: 5, requiredReturn: 7 });
  logSelfTest('Empty market price is required', Boolean(empty.marketPrice));

  const range = validateAllInputs({ marketPrice: 501, currentDividend: 5, requiredReturn: 7 });
  logSelfTest('Price above max is rejected', Boolean(range.marketPrice));

  const negativeG = validateAllInputs({ marketPrice: 100, currentDividend: 10, requiredReturn: 7 });
  logSelfTest('Negative implied growth is rejected', Boolean(negativeG.financial));

  console.log('Self-tests complete');
}

// =============================================================================
// CLEANUP
// =============================================================================

/**
 * Cleanup function (called on page unload)
 */
function cleanup() {
  destroyChart();
  console.log('Calculator cleanup complete');
}

// Register cleanup
window.addEventListener('beforeunload', cleanup);

// =============================================================================
// START THE APPLICATION
// =============================================================================

// Wait for DOM to be ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  // DOM is already ready
  init();
}

// Export for potential external use
export { state, setState, updateCalculations };