/**
 * Shader Testing Environment - Main Controller
 * Handles shader registration, initialization, and switching
 */

const ShaderRegistry = {
	shaders: {},
	currentShader: null,
	currentContext: null,
	performanceWarningShown: false,

	/**
	 * Register a shader configuration
	 * @param {string} id - Unique identifier for the shader
	 * @param {object} config - Shader configuration object
	 * @param {string} description - Human-readable description
	 * @param {object} options - Optional metadata (e.g., { expensive: true })
	 */
	register: function (id, config, description, options = {}) {
		this.shaders[id] = {
			config: config,
			description: description,
			expensive: options.expensive || false
		};
	},

	/**
	 * Check if current display resolution is high (4K or higher)
	 * @returns {boolean} True if resolution is 4K or higher
	 */
	isHighResolution: function () {
		const width = window.screen.width * (window.devicePixelRatio || 1);
		const height = window.screen.height * (window.devicePixelRatio || 1);
		const totalPixels = width * height;
		return totalPixels >= 3840 * 2160;
	},

	/**
	 * Show performance warning dialog
	 * @param {string} shaderId - Shader identifier
	 * @param {Function} onConfirm - Callback when user confirms
	 * @param {Function} onCancel - Callback when user cancels
	 */
	showPerformanceWarning: function (shaderId, onConfirm, onCancel) {
		const shaderDef = this.shaders[shaderId];
		const modal = document.createElement('div');
		modal.id = 'performance-warning-modal';
		modal.className = 'performance-warning-modal';

		const resolution = `${window.screen.width * (window.devicePixelRatio || 1)}x${window.screen.height * (window.devicePixelRatio || 1)}`;
		const pixelCount = (window.screen.width * (window.devicePixelRatio || 1) * window.screen.height * (window.devicePixelRatio || 1)).toLocaleString();

		modal.innerHTML = `
      <div class="performance-warning-content">
        <h2>⚠️ Performance Warning</h2>
        <p>This shader is computationally expensive and may cause high GPU usage.</p>
        <div class="warning-details">
          <p><strong>Display Resolution:</strong> ${resolution}</p>
          <p><strong>Total Pixels:</strong> ${pixelCount}</p>
          <p><strong>Shader:</strong> ${shaderId}</p>
        </div>
        <p class="warning-message">Running this shader at full resolution may cause:</p>
        <ul>
          <li>High GPU usage and fan noise</li>
          <li>Increased power consumption</li>
          <li>Potential browser slowdown</li>
        </ul>
        <div class="warning-actions">
          <button id="warning-continue" class="warning-btn warning-btn-primary">Continue Anyway</button>
          <button id="warning-cancel" class="warning-btn warning-btn-secondary">Cancel</button>
        </div>
        <label class="warning-checkbox">
          <input type="checkbox" id="warning-dont-show">
          Don't show this warning again
        </label>
      </div>
    `;

		document.body.appendChild(modal);

		const dontShowAgain = localStorage.getItem('shader-performance-warning-disabled') === 'true';
		if (dontShowAgain) {
			onConfirm();
			modal.remove();
			return;
		}

		document.getElementById('warning-continue').addEventListener('click', () => {
			const checkbox = document.getElementById('warning-dont-show');
			if (checkbox.checked) {
				localStorage.setItem('shader-performance-warning-disabled', 'true');
			}
			modal.remove();
			onConfirm();
		});

		document.getElementById('warning-cancel').addEventListener('click', () => {
			modal.remove();
			if (onCancel) onCancel();
		});

		modal.addEventListener('click', (e) => {
			if (e.target === modal) {
				modal.remove();
				if (onCancel) onCancel();
			}
		});
	},

	/**
	 * Initialize and start a shader by its ID
	 * @param {string} id - Shader identifier
	 */
	start: function (id) {
		if (!this.shaders[id]) {
			console.error('Shader not found:', id);
			return;
		}

		const shaderDef = this.shaders[id];
		const isHighRes = this.isHighResolution();
		const isExpensive = shaderDef.expensive;

		if (isExpensive && isHighRes) {
			this.showPerformanceWarning(id, () => {
				this._startShader(id);
			}, () => {
				const selector = document.getElementById('shader-select');
				if (selector && this.currentShader) {
					selector.value = this.currentShader;
				}
			});
		} else {
			this._startShader(id);
		}
	},

	/**
	 * Check if WebGL is disabled (session-only, persists in current tab)
	 * @returns {boolean} True if WebGL is disabled
	 */
	isWebGLDisabled: function () {
		return sessionStorage.getItem('webgl-disabled') === 'true';
	},

	/**
	 * Internal method to actually start the shader
	 * @param {string} id - Shader identifier
	 * @private
	 */
	_startShader: function (id) {
		this.stop();
		this.currentShader = id;

		const shaderDef = this.shaders[id];
		const originalConfig = shaderDef.config;

		// Wrap callbacks to check if context is still active
		const wrappedConfig = Object.assign({}, originalConfig);
		const registry = this;

		if (originalConfig.onBeforeFrame) {
			wrappedConfig.onBeforeFrame = function (ctx) {
				if (ctx._stopped) return;
				originalConfig.onBeforeFrame(ctx);
			};
		}

		if (originalConfig.onAfterFrame) {
			wrappedConfig.onAfterFrame = function (ctx) {
				if (ctx._stopped) return;
				originalConfig.onAfterFrame(ctx);
			};
		}

		if (originalConfig.onResize) {
			wrappedConfig.onResize = function (width, height, ctx) {
				if (ctx && ctx._stopped) return;
				originalConfig.onResize(width, height, ctx);
			};
		}

		// Wrap onError callback to create notification and call original if present
		const originalOnError = wrappedConfig.onError;
		wrappedConfig.onError = function (error, canvas) {
			// Add fallback class to body for CSS fallback background
			document.body.classList.add('shader-web-background-fallback');
			// Create notification element only when shader cannot be displayed
			createWebGLNotification();
			console.error('Shader initialization failed:', error);
			registry.updateInfo('Error: ' + error.message);
			// Call original onError if it exists
			if (originalOnError) {
				originalOnError(error, canvas);
			}
		};

		// Check if WebGL is disabled - if so, simulate an error
		if (this.isWebGLDisabled()) {
			const mockError = new Error('WebGL support disabled for testing');
			mockError.name = 'shaderWebBackground.GlError';
			// The library passes a canvas too, and the shaders' onError relies on it
			wrappedConfig.onError(mockError, document.createElement('canvas'));
			return;
		}

		try {
			this.currentContext = shaderWebBackground.shade(wrappedConfig);
			this.updateInfo(shaderDef.description);
		} catch (error) {
			// Add fallback class to body for CSS fallback background
			document.body.classList.add('shader-web-background-fallback');
			createWebGLNotification();
			console.error('Failed to start shader:', error);
			this.updateInfo('Error: ' + error.message);
		}
	},

	/**
	 * Stop the current shader and remove its canvas
	 */
	stop: function () {
		if (this.currentContext) {
			// Mark context as stopped so callbacks can detect it
			this.currentContext._stopped = true;

			// Force lose the WebGL context to stop rendering
			const gl = this.currentContext.gl;
			const loseContext = gl.getExtension('WEBGL_lose_context');
			if (loseContext) {
				loseContext.loseContext();
			}
		}
		const existingCanvas = document.getElementById('shader-web-background');
		if (existingCanvas) {
			existingCanvas.remove();
		}
		this.currentContext = null;
	},

	/**
	 * Update the shader info display
	 * @param {string} description - Description text
	 */
	updateInfo: function (description) {
		const infoEl = document.getElementById('shader-info');
		if (infoEl) {
			infoEl.innerHTML = description;
		}
	}
};

// Create WebGL unsupported notification element
function createWebGLNotification() {
	// Check if notification already exists
	if (document.getElementById('webgl-notification')) {
		return;
	}
	const notification = document.createElement('div');
	notification.id = 'webgl-notification';
	notification.className = 'webgl-notification';
	notification.innerHTML = `
		<div class="webgl-notification-content">
			<div class="webgl-notification-title">⚠️ WebGL unavailable</div>
			<div class="webgl-notification-message">Your browser or device cannot display these graphics (WebGL required). Please try a different browser or device.</div>
		</div>
		<button class="webgl-notification-close" aria-label="Close notification">×</button>
	`;
	document.body.appendChild(notification);

	// Add close button functionality
	const closeBtn = notification.querySelector('.webgl-notification-close');
	if (closeBtn) {
		closeBtn.addEventListener('click', function () {
			notification.remove();
		});
	}
}

/**
 * Toggle WebGL support (session-only, persists in current tab)
 */
function toggleWebGL() {
	const isDisabled = ShaderRegistry.isWebGLDisabled();
	sessionStorage.setItem('webgl-disabled', (!isDisabled).toString());
	// Reload page to reinitialize shader
	location.reload();
}

/**
 * Update WebGL toggle checkbox state
 */
function updateWebGLToggleCheckbox() {
	const toggleCheckbox = document.getElementById('webgl-toggle');
	if (toggleCheckbox) {
		const isDisabled = ShaderRegistry.isWebGLDisabled();
		toggleCheckbox.checked = isDisabled;
	}
}

/**
 * Initialize the shader selector and start the default shader
 */
function initShaderEnvironment() {
	const selector = document.getElementById('shader-select');

	selector.addEventListener('change', function () {
		ShaderRegistry.start(this.value);
	});

	// Set up WebGL toggle checkbox
	const toggleCheckbox = document.getElementById('webgl-toggle');
	if (toggleCheckbox) {
		toggleCheckbox.addEventListener('change', toggleWebGL);
		updateWebGLToggleCheckbox();
	}

	// Start with the first shader (library will handle errors via onError)
	ShaderRegistry.start(selector.value);
}

// Initialize after all scripts are loaded (window.load waits for all resources)
window.addEventListener('load', initShaderEnvironment);
