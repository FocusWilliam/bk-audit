/*
  TencentBlueKing is pleased to support the open source community by making
  蓝鲸智云 - 审计中心 (BlueKing - Audit Center) available.
  Copyright (C) 2023 THL A29 Limited,
  a Tencent company. All rights reserved.
  Licensed under the MIT License (the "License");
  you may not use this file except in compliance with the License.
  You may obtain a copy of the License at http://opensource.org/licenses/MIT
  Unless required by applicable law or agreed to in writing,
  software distributed under the License is distributed on
  an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND,
  either express or implied. See the License for the
  specific language governing permissions and limitations under the License.
  We undertake not to change the open source license (MIT license) applicable
  to the current version of the project delivered to anyone in the future.
*/
import Components from 'unplugin-vue-components/vite';
import { fileURLToPath, URL } from 'url';
import { defineConfig, loadEnv } from 'vite';
import VitePluginHtmlEnv from 'vite-plugin-html-env';
import monacoEditorPlugin from 'vite-plugin-monaco-editor';

import basicSsl from '@vitejs/plugin-basic-ssl';
import vue from '@vitejs/plugin-vue';
import vueJsx from '@vitejs/plugin-vue-jsx';

type HtmlEnvPluginOptions = {
  prefix?: string,
  suffix?: string,
  envPrefixes?: string,
};

// vite-plugin-html-env 旧版 API，Vite 5+ 需适配为 handler
const wrapHtmlEnvPlugin = (options: HtmlEnvPluginOptions) => {
  const plugin = VitePluginHtmlEnv(options);
  const { transformIndexHtml } = plugin as {
    transformIndexHtml?: {
      transform?: (html: string, ctx: unknown) => string,
      enforce?: 'pre' | 'post',
    },
  };

  if (transformIndexHtml?.transform) {
    return {
      ...plugin,
      transformIndexHtml: {
        ...(transformIndexHtml.enforce ? { order: transformIndexHtml.enforce } : {}),
        handler: transformIndexHtml.transform.bind(transformIndexHtml),
      },
    };
  }

  return plugin;
};

const parseAllowedHosts = (raw: string | undefined) => {
  const source = (raw || '[]').trim().replace(/^\[|\]$/g, '');
  return source
    .split(',')
    .map(host => host.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean);
};

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), 'ALLOWED_');
  const isDevelopment = mode === 'development';
  // 主工作区不设置该变量，端口仍是 8082。worktree 的 npm run dev 会注入。
  const worktreeDevPort = Number(process.env.WORKTREE_DEV_PORT);
  const devPort = Number.isInteger(worktreeDevPort) && worktreeDevPort > 0 ? worktreeDevPort : 8082;
  // .env.local 的 ALLOWED_HOSTS，写法同 ['a', 'b']。未配置时仍允许。
  const allowedHosts = parseAllowedHosts(env.ALLOWED_HOSTS);

  return {
    // logLevel: 'error',
    base: process.env.AUDIT_VITE_BUILD_BASE_DIR || '/',
    publicDir: 'static',
    plugins: [
      vue({
        script: {
          defineModel: true,
        },
      }),
      vueJsx(),
      basicSsl(),
      monacoEditorPlugin({}),
      isDevelopment && wrapHtmlEnvPlugin({
        prefix: '{{ ',
        suffix: ' }}',
        envPrefixes: 'AUDIT_',
      }),
      Components({
        dts: true,
        include: [/src\/components/],
      }),
    ].filter(_ => _),
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        '@lib': fileURLToPath(new URL('./lib', import.meta.url)),
        '@service': fileURLToPath(new URL('./src/domain/service', import.meta.url)),
        '@model': fileURLToPath(new URL('./src/domain/model', import.meta.url)),
        '@components': fileURLToPath(new URL('./src/components', import.meta.url)),
        '@views': fileURLToPath(new URL('./src/views', import.meta.url)),
        '@hooks': fileURLToPath(new URL('./src/hooks', import.meta.url)),
        '@directives': fileURLToPath(new URL('./src/directives', import.meta.url)),
        '@router': fileURLToPath(new URL('./src/router', import.meta.url)),
        '@utils': fileURLToPath(new URL('./src/utils', import.meta.url)),
        '@css': fileURLToPath(new URL('./src/css', import.meta.url)),
        '@language': fileURLToPath(new URL('./src/language', import.meta.url)),
        '@images': fileURLToPath(new URL('./src/images', import.meta.url)),
      },
    },
    envPrefix: 'AUDIT_',
    optimizeDeps: {
      include: ['vue', 'vue-router', 'vue-i18n', 'mitt'],
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/vue/')
              || id.includes('node_modules/@vue/')
              || id.includes('node_modules/vue-router')
              || id.includes('node_modules/vue-i18n')) {
              return 'vue-vendor';
            }
          },
        },
      },
    },
    server: {
      host: '0.0.0.0',
      https: {},
      // HTTPS 下页面请求不校验 Host，WebSocket 仍校验。
      // 用 devcloud 域名访问时握手会 400，客户端再去连 localhost 的自签名证书，页面就会一直刷新。
      allowedHosts: allowedHosts.length > 0 ? allowedHosts : true,
      ws: {
        protocol: 'wss',
        clientPort: devPort,
      },
      port: devPort,
      strictPort: true,
    },
  };
});
