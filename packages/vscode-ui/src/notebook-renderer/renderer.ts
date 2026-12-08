import { createApp } from 'vue';
import type { ActivationFunction } from 'vscode-notebook-renderer';
import AppVscode from '../vscode-webview/AppVscode.vue';

// Make sure to import the CSS styles properly so they are bundled
import '@/assets/main.css';
import '../vscode-webview/vscode-theme.css';

const rendererStyles = (globalThis as typeof globalThis & { __rdfSketchRendererStyles?: string }).__rdfSketchRendererStyles;

export const activate: ActivationFunction = (_context) => {
    return {
        renderOutputItem(data, element) {
            // Clear existing content
            element.innerHTML = '';

            // Create an iframe to sandbox the Vue app
            const iframe = document.createElement('iframe');
            iframe.style.width = '100%';
            iframe.style.height = '650px';
            iframe.style.border = 'none';
            iframe.style.resize = 'vertical';
            iframe.style.overflow = 'hidden';
            // Append iframe first so it has a contentWindow
            element.appendChild(iframe);

            const iframeDoc = iframe.contentWindow?.document;
            if (!iframeDoc) return;

            if (rendererStyles === undefined) {
                throw new Error('RDF Sketch notebook renderer styles were not bundled');
            }
            const style = iframeDoc.createElement('style');
            style.textContent = rendererStyles;
            iframeDoc.head.appendChild(style);

            // Keep the iframe's HTML class in sync with the parent's theme.
            const syncTheme = () => {
                const parentIsDark = document.body.classList.contains('vscode-dark');
                if (parentIsDark) {
                    iframeDoc.documentElement.classList.add('vscode-dark');
                    iframeDoc.body.classList.add('vscode-dark');
                } else {
                    iframeDoc.documentElement.classList.remove('vscode-dark');
                    iframeDoc.body.classList.remove('vscode-dark');
                }

                const parentStyles = getComputedStyle(document.body);
                for (let index = 0; index < parentStyles.length; index += 1) {
                    const property = parentStyles.item(index);
                    if (property.startsWith('--vscode-')) {
                        iframeDoc.documentElement.style.setProperty(property, parentStyles.getPropertyValue(property));
                    }
                }
            };
            syncTheme();

            const observer = new MutationObserver(syncTheme);
            observer.observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] });
            observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });

            const container = iframeDoc.createElement('div');
            container.style.height = '100%';
            container.style.width = '100%';
            iframeDoc.body.style.height = '100vh';
            iframeDoc.body.style.margin = '0';
            iframeDoc.body.appendChild(container);

            const app = createApp(AppVscode, {
                rdfString: data.text(),
                contentType: data.mime
            });

            app.mount(container);
        }
    };
};
