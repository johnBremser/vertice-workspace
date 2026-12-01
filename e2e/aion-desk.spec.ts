import fs from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import {
  REAL_CORE_AGENTS_MANAGEMENT_V022,
  REAL_CORE_ASSISTANTS_V022,
  REAL_CORE_HEALTH_V022,
} from '../src/services/__tests__/fixtures/coreV022RealPayloads';

test.describe('Vértice Workspace — AionCore Local E2E', () => {
  test('starts cleanly in AionCore local mode without demo seeds, authenticates and auto-loads real CLI models, manages project/conversation/tasks/context/backup, and preserves layout across themes and viewports', async ({
    page,
  }, testInfo) => {
    let authenticated = false;
    let useEmptyCliCatalogs = false;
    let useNativeCliModels = false;
    const openCodeModels = [
      { id: 'opencode/test-first', label: 'OpenCode Teste 1' },
      { id: 'opencode/test-second', label: 'OpenCode Teste 2' },
    ];
    const assistantModelRequests: string[] = [];
    const nativeCliModels = {
      codex: { id: 'gpt-6.2-sol', label: 'GPT-6.2-Sol' },
      antigravity: { id: 'gemini-4-hydrogen-high', label: 'Gemini 4 Hydrogen (High)' },
      opencode: { id: 'openrouter/openrouter/free', label: 'OpenRouter Free' },
    };
    const testOpenRouterKey = 'sk-or-v1-e2e-key-not-a-real-credential';
    let directOpenRouterSetup = false;
    let savedOpenRouterKey = false;
    await page.route('**/__vertice_local/setup/openrouter', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({ json: { available: directOpenRouterSetup } });
        return;
      }
      savedOpenRouterKey = route.request().postDataJSON()?.key === testOpenRouterKey;
      await route.fulfill({ json: { ok: savedOpenRouterKey } });
    });

    for (const [provider, model] of Object.entries(nativeCliModels)) {
      await page.route(`**/__vertice_local/cli-models/${provider}`, (route) =>
        route.fulfill({ json: { models: useNativeCliModels ? [model] : [] } }),
      );
    }

    await page.route('**/health', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(REAL_CORE_HEALTH_V022),
      });
    });

    await page.route('**/api/auth/status', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          is_authenticated: authenticated,
          needs_setup: false,
          user: authenticated ? { id: 'usr_e2e', username: 'admin' } : null,
        }),
      });
    });

    await page.route('**/login', async (route) => {
      authenticated = true;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          message: 'Login realizado com sucesso',
          user: { id: 'usr_e2e', username: 'admin' },
        }),
      });
    });

    await page.route('**/api/agents/management', async (route) => {
      if (!authenticated) {
        await route.fulfill({ status: 401, body: JSON.stringify({ error: 'Unauthorized' }) });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: [
            ...REAL_CORE_AGENTS_MANAGEMENT_V022.map((agent) =>
              useEmptyCliCatalogs && ['codex', 'antigravity'].includes(agent.backend)
                ? { ...agent, available_models: undefined }
                : agent,
            ),
            {
              id: 'opencode-e2e',
              name: 'OpenCode',
              backend: 'opencode',
              installed: true,
              enabled: true,
              status: 'online',
              available_models: { available_models: openCodeModels },
            },
          ],
        }),
      });
    });

    await page.route('**/api/assistants', async (route) => {
      if (!authenticated) {
        await route.fulfill({ status: 401, body: JSON.stringify({ error: 'Unauthorized' }) });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: [
            ...REAL_CORE_ASSISTANTS_V022,
            {
              id: 'bare:opencode-e2e',
              name: 'OpenCode',
              agent_id: 'opencode-e2e',
              enabled: true,
              team_selectable: true,
            },
          ],
        }),
      });
    });

    await page.route('**/api/teams', async (route) => {
      if (route.request().method() === 'POST') {
        const reqBody = route.request().postDataJSON() as { name?: string; agents?: Array<{ model?: string }> };
        if (reqBody.name === '__vertice_internal_assistant__') {
          assistantModelRequests.push(reqBody.agents?.[0]?.model ?? '');
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: {
              id: 'team_ast_e2e',
              name: reqBody?.name ?? '__vertice_internal_assistant__',
              assistants: [
                {
                  slot_id: 'slot_ast_1',
                  name: 'Assistente Vértice',
                  role: 'lead',
                  conversation_id: 'conv_ast_1',
                  backend: 'codex',
                  model: reqBody?.agents?.[0]?.model ?? 'gpt-5.6-luna',
                },
              ],
              created_at: 1,
              updated_at: 1,
            },
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: [] }),
      });
    });

    await page.route('**/api/ws-token', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          ws_token: 'ws_tok_e2e',
          expires_in: 300,
        }),
      });
    });

    await page.route('**/api/fs/upload', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: 'C:/tmp/e2e/uploaded-file.png',
        }),
      });
    });

    await page.routeWebSocket('**/ws**', (ws) => {
      ws.onMessage(() => {
        // Keep connection open for E2E messaging
      });
    });

    await page.route('**/api/teams/team_ast_e2e/messages', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            enqueue_status: 'accepted',
            message_id: 'msg_e2e_ast_1',
            run: {
              team_id: 'team_ast_e2e',
              team_run_id: 'run_e2e_ast_1',
              source: 'user_message',
              has_user_intervention: false,
              target_slot_id: 'slot_ast_1',
              target_role: 'lead',
              status: 'accepted',
              queued_intent_count: 0,
              starting_batch_count: 0,
              running_batch_count: 1,
              active_enqueue_lease_count: 0,
              slot_work: [],
            },
          },
        }),
      });
    });

    await page.route('**/__vertice_local/picker/browse**', async (route) => {
      const reqUrl = new URL(route.request().url());
      const requestedPath = reqUrl.searchParams.get('path') ?? '';
      const insideProject = requestedPath.includes('projeto-e2e');
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          currentPath: insideProject ? 'C:/fontes/projeto-e2e' : 'C:/fontes',
          parentPath: insideProject ? 'C:/fontes' : 'C:/',
          roots: [{ name: 'C:', path: 'C:/' }],
          shortcuts: [{ label: 'Workspace', path: 'C:/fontes' }],
          directories: insideProject
            ? []
            : [{ name: 'projeto-e2e', path: 'C:/fontes/projeto-e2e' }],
        }),
      });
    });

    await page.route('**/__vertice_local/picker/create', async (route) => {
      const payload = route.request().postDataJSON() as {
        parentPath?: string;
        folderName?: string;
      };
      const created = `${(payload.parentPath ?? 'C:/fontes').replace(/\/+$/, '')}/${payload.folderName ?? 'nova-pasta'}`;
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          createdPath: created,
          listing: {
            currentPath: created,
            parentPath: payload.parentPath ?? 'C:/fontes',
            roots: [{ name: 'C:', path: 'C:/' }],
            shortcuts: [{ label: 'Workspace', path: 'C:/fontes' }],
            directories: [],
          },
        }),
      });
    });

    await page.goto('/');

    // 1. Starts directly in AionCore local mode with ZERO demonstration data
    await expect(page.getByText('Portal de demonstração')).toHaveCount(0);
    await expect(page.getByText(/\(Demonstração\)/i)).toHaveCount(0);
    await expect(page.getByText(/AionCore local/i).first()).toBeVisible();
    await expect(
      page.getByText('Pronto para operar com seus agentes locais'),
    ).toBeVisible();

    // 2. Open Settings, log in to AionCore, and verify real CLI catalog auto-loads
    await page.getByRole('button', { name: /Configurações/i }).first().click();
    const agentSetup = page.getByRole('region', {
      name: 'Encontrar ou instalar um agente',
    });
    await expect(agentSetup.getByRole('link', { name: 'Instalar OpenCode' }))
      .toHaveAttribute('href', 'https://opencode.ai/docs/#install');
    await expect(agentSetup.getByRole('link', { name: 'Instalar Claude Code' }))
      .toBeVisible();
    await expect(agentSetup.getByRole('button', { name: 'Conectar OpenRouter' }))
      .toHaveCount(0);
    await expect(page.getByLabel('Usuário WebUI')).toBeVisible();
    await page.getByLabel('Usuário WebUI').fill('admin');
    await page.getByLabel('Senha (não persistida)').fill('senha-teste');
    await page.getByRole('button', { name: /Autenticar \(\/login\)/i }).click();

    // Login form collapses into authenticated bar and real CLI catalog auto-loads
    await expect(
      page.getByText(/Sessão WebUI autenticada no navegador/i),
    ).toBeVisible();
    await expect(
      page
        .getByRole('region', { name: /Catálogo de conexões e adaptadores/i })
        .getByText('Codex (AionCore)')
        .first(),
    ).toBeVisible();
    await expect(page.getByText('Carregado (1)').first()).toBeVisible();
    await agentSetup.getByRole('button', { name: 'Conectar OpenRouter' }).click();
    const openRouterKey = agentSetup.getByLabel('Chave de API do OpenRouter');
    await expect(agentSetup.getByText(/Configuração direta indisponível/)).toBeVisible();
    await expect(openRouterKey).toHaveCount(0);
    directOpenRouterSetup = true;
    await agentSetup.getByRole('button', { name: 'Conectar OpenRouter' }).click();
    await expect(openRouterKey).toHaveAttribute('type', 'password');
    await openRouterKey.fill(testOpenRouterKey);
    await agentSetup.getByRole('button', { name: 'Salvar no OpenCode' }).click();
    await expect(agentSetup.getByText('Chave salva pelo OpenCode.', { exact: false }))
      .toBeVisible();
    expect(savedOpenRouterKey).toBe(true);
    await expect(openRouterKey).toHaveCount(0);

    // 3. Create a real project and conversation using the discovered Core CLIs
    await page.getByRole('button', { name: /Voltar às conversas/i }).click();
    await page.getByRole('button', { name: /Novo projeto/i }).first().click();
    await page.getByLabel('Nome do projeto').fill('Projeto Real E2E');
    await page.getByRole('button', { name: 'Selecionar pasta do workspace' }).click();
    await page.getByRole('listitem').filter({ hasText: 'projeto-e2e' }).click();
    await page.getByRole('button', { name: 'Nova pasta' }).click();
    await page.getByPlaceholder('Ex.: meu-novo-projeto').fill('subpasta-nova');
    await page.getByRole('button', { name: 'Criar', exact: true }).click();
    await page.getByRole('button', { name: 'Selecionar esta pasta' }).click();
    await expect(page.getByLabel('Caminho do workspace')).toHaveValue('C:/fontes/projeto-e2e/subpasta-nova');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByText('Projeto Real E2E').first()).toBeVisible();

    // Edit project description & path in Editar projeto modal
    await page.getByRole('button', { name: 'Editar projeto Projeto Real E2E' }).click();
    await page.getByLabel('Descrição curta (opcional)').fill('Descrição ajustada E2E');
    await page.getByLabel('Caminho do workspace').fill('C:/fontes/projeto-e2e-v2');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByText('C:/fontes/projeto-e2e-v2').first()).toBeVisible();

    await page
      .getByRole('button', { name: /Nova conversa em Projeto Real E2E/i })
      .click();
    await page.getByLabel('Título da conversa').fill('Fluxo Real AionCore E2E');
    await page
      .getByLabel('Preset inicial de equipe')
      .selectOption('preset_terra_sol_gemini');
    await page.getByRole('button', { name: 'Salvar' }).click();

    await expect(page.getByRole('tab', { name: /Terra 6\.1/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Sol 6\.1/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Gemini Hydrogen/i })).toBeVisible();
    await expect(page.getByText(/\(Demonstração\)/i)).toHaveCount(0);

    // 3b. Verify real CLI models appear in the conversation's participant settings
    await page.getByRole('button', { name: /Configurações/i }).first().click();
    await expect(
      page.locator('option', { hasText: /GPT-5\.6-Luna/i }).first(),
    ).toBeAttached();
    await page.getByRole('button', { name: /Voltar às conversas/i }).click();

    // 4. Open Trabalho drawer if closed, create a task, and publish Shared Context v1
    const tasksTab = page.getByRole('tab', { name: /Tarefas/i });
    if (!(await tasksTab.isVisible().catch(() => false))) {
      await page.getByRole('button', { name: /Trabalho/i }).click();
    }
    await tasksTab.click();
    await page.getByRole('button', { name: /Nova tarefa/i }).click();
    await page.getByLabel('Título').fill('Validar catálogo real do CLI');
    await page.getByRole('button', { name: 'Criar tarefa' }).click();
    await expect(
      page.getByRole('heading', { name: 'Validar catálogo real do CLI' }),
    ).toBeVisible();

    await page.getByRole('tab', { name: /Contexto compartilhado/i }).click();
    await page.getByRole('button', { name: /Nova revisão/i }).click();
    await page.getByLabel('Resumo da alteração').fill('Revisão E2E AionCore');
    await page.getByRole('button', { name: /Publicar revisão/i }).click();
    await expect(page.getByText('Revisão E2E AionCore').first()).toBeVisible();

    await page.getByRole('button', { name: 'Fechar painel lateral' }).click();

    // 5. Real JSON Backup Export -> Upload -> Validate -> Import as Copy (preserving live Core session)
    await page.getByRole('button', { name: /Exportar \/ Backup/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page
      .getByRole('button', { name: /Backup JSON completo do workspace/i })
      .click();
    const download = await downloadPromise;
    const savedBackupPath = path.join(testInfo.outputDir, download.suggestedFilename());
    await download.saveAs(savedBackupPath);

    const exportedJsonText = await fs.readFile(savedBackupPath, 'utf8');
    expect(exportedJsonText).toContain('"exportSchemaVersion": "2.0.0"');
    expect(exportedJsonText).toContain('Fluxo Real AionCore E2E');
    expect(exportedJsonText).not.toContain('aionui-csrf-token');
    expect(exportedJsonText).not.toContain(testOpenRouterKey);

    await page.locator('#backup-file-input').setInputFiles(savedBackupPath);
    await expect(page.getByText('Backup validado antes da importação')).toBeVisible();
    await page.getByRole('button', { name: 'Importar como cópia' }).click();
    await expect(
      page.getByText(/Backup importado como cópia com novos identificadores/i),
    ).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.getByText(/\(cópia\)/i).first()).toBeVisible();

    // 6. Toggle theme and check responsive layout (1440, 1024, 390) + mobile drawers
    await page.getByRole('button', { name: /Mudar para tema (claro|escuro)/i }).click();
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflow).toBe(false);
    }

    // Mobile (390x844): open & close Trabalho drawer and project sidebar without horizontal overflow
    await page.getByRole('button', { name: /Trabalho/i }).click();
    await expect(page.getByRole('tab', { name: /Tarefas/i })).toBeVisible();
    await page.getByRole('button', { name: 'Fechar painel lateral' }).click();
    await expect(page.getByRole('button', { name: 'Fechar painel lateral' })).toHaveCount(0);

    await page
      .getByRole('button', { name: 'Alternar barra lateral de projetos' })
      .click();
    await expect(page.getByRole('button', { name: 'Fechar barra lateral' })).toBeVisible();
    await page.getByRole('button', { name: 'Fechar barra lateral' }).click();
    await expect(page.getByRole('button', { name: 'Fechar barra lateral' })).toHaveCount(0);

    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(mobileOverflow).toBe(false);

    // 7. Floating Assistant & Knowledge Base (offline KB search + selecting 1st synced provider as Assistant)
    await page
      .getByRole('button', { name: /Abrir Assistente e Base de Conhecimento do Vértice/i })
      .click();
    await page.getByRole('tab', { name: /Guia \/ KB/i }).click();
    await page.getByLabel('Buscar na Base de Conhecimento').fill('CSRF');
    await expect(
      page.getByText(/Diagnóstico e Solução de Erros Comuns/i).first(),
    ).toBeVisible();

    await page.getByRole('tab', { name: /Chat IA/i }).click();
    await page.getByLabel('Conexão / Provedor sincronizado').selectOption({
      label: 'OpenCode (AionCore)',
    });
    await page.getByRole('button', { name: 'Ativar Assistente' }).click();
    await expect(
      page.getByText(/Assistente pronto/i),
    ).toBeVisible();

    // Updating a saved preference must leave a pending model change intact.
    await page.getByRole('button', { name: 'Configurar Assistente' }).click();
    const floatingModel = page
      .getByLabel('Assistente Flutuante e Base de Conhecimento do Vértice')
      .getByLabel('Modelo do Assistente');
    await expect(floatingModel).toHaveValue(openCodeModels[0].id);
    await floatingModel.selectOption(openCodeModels[1].id);
    await page.getByRole('checkbox', { name: /Diagnóstico ao vivo/i }).uncheck();
    await expect(floatingModel).toHaveValue(openCodeModels[1].id);
    await page.getByRole('button', { name: 'Aplicar modelo' }).click();
    await expect.poll(() => assistantModelRequests).toEqual(
      openCodeModels.map((model) => model.id),
    );
    await expect(page.getByText('Assistente pronto (OpenCode Teste 2)')).toBeVisible();

    await page.getByRole('button', { name: 'Fechar Assistente' }).click();
    await page.getByRole('button', { name: /Configurações/i }).first().click();
    const settingsModel = page.getByLabel('Modelo do Assistente');
    await expect(settingsModel).toHaveValue(openCodeModels[1].id);
    await settingsModel.selectOption(openCodeModels[0].id);
    useEmptyCliCatalogs = true;
    await page.getByRole('button', { name: 'Sincronizar catálogo', exact: true }).click();
    await expect(page.getByText(/Catálogo sincronizado:/i)).toBeVisible();
    await expect(settingsModel).toHaveValue(openCodeModels[0].id);
    await page.getByRole('button', { name: 'Atualizar Assistente' }).click();
    await expect.poll(() => assistantModelRequests).toEqual([
      openCodeModels[0].id,
      openCodeModels[1].id,
      openCodeModels[0].id,
    ]);
    const settingsConnection = page.getByLabel('Conexão do Assistente');
    await settingsConnection.selectOption({ label: 'Codex (AionCore)' });
    await expect(settingsModel.locator('option')).toHaveText('Padrão do provedor');
    await page.getByRole('button', { name: 'Atualizar Assistente' }).click();
    await expect.poll(() => assistantModelRequests.at(-1)).toBe('default');
    await expect(page.getByText(/Ativo: Padrão do provedor/)).toBeVisible();

    await settingsConnection.selectOption({ label: 'Antigravity (AionCore)' });
    await expect(settingsModel.locator('option')).toHaveText('Padrão do provedor');
    await page.getByRole('button', { name: 'Atualizar Assistente' }).click();
    await expect.poll(() => assistantModelRequests.at(-1)).toBe('');
    await expect(page.getByRole('button', { name: 'Atualizar Assistente' })).toBeEnabled();
    useNativeCliModels = true;
    await page.getByRole('button', { name: 'Sincronizar catálogo', exact: true }).click();
    await expect(settingsModel.locator('option', {
      hasText: nativeCliModels.antigravity.label,
    })).toBeAttached();
    await settingsModel.selectOption(nativeCliModels.antigravity.id);
    await page.getByRole('button', { name: 'Atualizar Assistente' }).click();
    await expect.poll(() => assistantModelRequests.at(-1)).toBe(nativeCliModels.antigravity.id);
    await expect(page.getByText(/Ativo: Gemini 4 Hydrogen/)).toBeVisible();

    await settingsConnection.selectOption({ label: 'Codex (AionCore)' });
    await expect(settingsModel.locator('option', {
      hasText: nativeCliModels.codex.label,
    })).toBeAttached();
    await expect(page.getByLabel('Modelo / perfil de execução').locator(
      'option[value="gpt-6.2-sol"]',
    ).first()).toBeAttached();
    await settingsConnection.selectOption({ label: 'OpenCode (AionCore)' });
    await expect(settingsModel.locator('option', {
      hasText: nativeCliModels.opencode.label,
    })).toBeAttached();
    await page.getByRole('button', { name: /Voltar às conversas/i }).click();
    await page
      .getByRole('button', { name: /Abrir Assistente e Base de Conhecimento do Vértice/i })
      .click();
    await page.getByRole('tab', { name: /Chat IA/i }).click();

    // Attach a scope file, verify pending chip, send, and verify copy button on message
    await page
      .getByLabel('Selecionar arquivos ou imagens para anexar')
      .setInputFiles({
        name: 'escopo-projeto.md',
        mimeType: 'text/markdown',
        buffer: Buffer.from('# Escopo\nRecomendação de equipe no Vértice.'),
      });
    await expect(page.getByLabel('Anexos pendentes').getByText('escopo-projeto.md')).toBeVisible();
    await page.getByLabel('Pergunte ao Assistente do Vértice').fill('Qual equipe configurar?');
    await page.getByRole('button', { name: 'Enviar pergunta ao Assistente' }).click();
    await expect(page.getByText('Qual equipe configurar?')).toBeVisible();
    await expect(page.getByRole('status', { name: 'Assistente respondendo' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copiar mensagem para a área de transferência' }).first()).toBeVisible();

    const assistantMobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(assistantMobileOverflow).toBe(false);

    // Desktop viewport: test Expandir / Restaurar dimensions near sidebar & workspace tabs height
    await page.setViewportSize({ width: 1280, height: 800 });
    const aside = page.getByLabel('Assistente Flutuante e Base de Conhecimento do Vértice');
    await expect
      .poll(async () => Math.round((await aside.boundingBox())?.width ?? 0))
      .toBe(450);
    const compactBox = await aside.boundingBox();
    expect(compactBox).not.toBeNull();
    await page.getByRole('button', { name: 'Expandir janela do Assistente' }).click();
    await expect
      .poll(async () => Math.round((await aside.boundingBox())?.width ?? 0))
      .toBeGreaterThan(900);
    await expect
      .poll(async () => Math.round((await aside.boundingBox())?.height ?? 0))
      .toBeGreaterThan(640);
    const expandedBox = await aside.boundingBox();
    expect(expandedBox).not.toBeNull();
    expect(expandedBox!.width).toBeGreaterThan(compactBox!.width + 400);
    expect(expandedBox!.height).toBeGreaterThan(compactBox!.height);
    const assistantDesktopExpandedOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(assistantDesktopExpandedOverflow).toBe(false);
    await page.getByRole('button', { name: 'Restaurar tamanho do Assistente' }).click();
    await expect
      .poll(async () => Math.round((await aside.boundingBox())?.width ?? 0))
      .toBe(450);

    await page.getByRole('button', { name: 'Fechar Assistente' }).click();
    await expect(
      page.getByRole('button', { name: /Abrir Assistente e Base de Conhecimento do Vértice/i }),
    ).toBeVisible();
  });
});
