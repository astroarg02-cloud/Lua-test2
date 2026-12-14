import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../domain/entities/lua_script.dart';
import '../../domain/entities/privilege_status.dart';
import '../providers/app_providers.dart';
import '../widgets/console_panel.dart';
import '../widgets/pill_button.dart';
import '../widgets/script_list_tile.dart';
import '../widgets/shizuku_help_dialog.dart';
import '../widgets/status_chip.dart';
import '../widgets/target_game_card.dart';
import 'settings_screen.dart';

class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final settings = ref.watch(settingsProvider);
    final scriptsState = ref.watch(scriptsProvider);
    final env = ref.watch(environmentProvider);
    final accent = Theme.of(context).colorScheme.primary;

    final targetGame = env.selectedGame(settings.targetPackage);
    final selectedScript = scriptsState.selectedScript;

    final canInject = !env.injection.isRunning &&
        selectedScript != null &&
        env.privilege.active != ActivePrivilege.none &&
        (targetGame?.installed ?? false) &&
        (targetGame?.isRunning ?? false);

    final String? blockerReason = switch ((
      env.injection.isRunning,
      env.privilege.active == ActivePrivilege.none,
      selectedScript == null,
      targetGame?.installed ?? false,
      targetGame?.isRunning ?? false,
    )) {
      (true, _, _, _, _) => null,
      (_, true, _, _, _) => env.privilege.message,
      (_, _, true, _, _) => 'Añade o selecciona un script Lua para continuar.',
      (_, _, _, false, _) =>
        'El paquete ${targetGame?.displayName ?? settings.targetPackage} no está instalado.',
      (_, _, _, true, false) =>
        'Abre ${targetGame?.displayName ?? settings.targetPackage} para activar su proceso.',
      _ => null,
    };

    return Scaffold(
      appBar: AppBar(
        toolbarHeight: 62,
        leadingWidth: 54,
        leading: Padding(
          padding: const EdgeInsets.only(left: 14),
          child: Center(
            child: ClipRRect(
              borderRadius: BorderRadius.circular(10),
              child: Image.asset(
                'assets/images/app_icon.png',
                width: 34,
                height: 34,
                fit: BoxFit.cover,
              ),
            ),
          ),
        ),
        title: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text('Lua6'),
            Text(
              '𝗦𝗲𝗶𝘀𝟲 𝗧𝗲𝗮𝗺®',
              style: TextStyle(
                fontSize: 11.5,
                fontWeight: FontWeight.w500,
                letterSpacing: 0.2,
                color: Theme.of(context)
                    .textTheme
                    .bodySmall
                    ?.color
                    ?.withValues(alpha: 0.72),
              ),
            ),
          ],
        ),
        actions: [
          IconButton(
            onPressed: () {
              Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const SettingsScreen()),
              );
            },
            icon: const Icon(Icons.tune_rounded),
            tooltip: 'Ajustes',
          ),
        ],
      ),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 20),
                children: [
                  Row(
                    children: [
                      StatusChip(
                        privilege: env.privilege.active,
                        isScriptRunning: env.injection.isRunning,
                        onTap: () => _handlePrivilegeTap(context, ref, env.privilege),
                      ),
                      const Spacer(),
                      TextButton(
                        onPressed: () => _showImportMenu(context, ref),
                        child: const Text(
                          'Añadir script',
                          style: TextStyle(fontWeight: FontWeight.w600),
                        ),
                      ),
                    ],
                  ),
                  if (env.privilege.active == ActivePrivilege.none) ...[
                    const SizedBox(height: 10),
                    _PrivilegeBanner(
                      message: env.privilege.message,
                      showAuthorizeShizuku: env.privilege.shizukuInstalled &&
                          !env.privilege.shizukuPermissionGranted,
                      authorizeLabel: env.privilege.shizukuRunning
                          ? 'Autorizar'
                          : 'Abrir Shizuku',
                      onAuthorize: () async {
                        if (env.privilege.shizukuRunning) {
                          await requestAndGuideShizuku(context, ref);
                        } else {
                          final opened = await ref
                              .read(environmentProvider.notifier)
                              .openShizukuApp();
                          if (!opened && context.mounted) {
                            _showMessage(context, 'No se pudo abrir Shizuku.');
                          }
                        }
                      },
                    ),
                  ],
                  const SizedBox(height: 14),
                  TargetGameCard(
                    game: targetGame,
                    fallbackPackage: settings.targetPackage,
                    onRefresh: () => ref.read(environmentProvider.notifier).refreshAll(),
                  ),
                  const SizedBox(height: 18),
                  const Padding(
                    padding: EdgeInsets.only(left: 4, bottom: 8),
                    child: Text(
                      'SCRIPTS GUARDADOS',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        letterSpacing: 0.6,
                      ),
                    ),
                  ),
                  Card(
                    clipBehavior: Clip.antiAlias,
                    child: scriptsState.loading
                        ? const Padding(
                            padding: EdgeInsets.all(24),
                            child: Center(child: CircularProgressIndicator.adaptive()),
                          )
                        : scriptsState.items.isEmpty
                            ? const Padding(
                                padding: EdgeInsets.all(24),
                                child: Text(
                                  'No hay scripts. Usa "Añadir script" para importar o pegar código Lua.',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(fontSize: 14),
                                ),
                              )
                            : Column(
                                children: [
                                  for (int i = 0; i < scriptsState.items.length; i++) ...[
                                    if (i > 0) const Divider(indent: 50),
                                    ScriptListTile(
                                      script: scriptsState.items[i],
                                      selected: scriptsState.items[i].id == selectedScript?.id,
                                      onTap: () => ref
                                          .read(scriptsProvider.notifier)
                                          .select(scriptsState.items[i].id),
                                      onLongPress: () => _showRenameDialog(
                                        context,
                                        ref,
                                        scriptsState.items[i],
                                      ),
                                      onConfirmDelete: () async {
                                        final err = await ref
                                            .read(scriptsProvider.notifier)
                                            .delete(scriptsState.items[i]);
                                        if (err != null && context.mounted) {
                                          _showMessage(context, err);
                                          return false;
                                        }
                                        return true;
                                      },
                                    ),
                                  ],
                                ],
                              ),
                  ),
                  const SizedBox(height: 18),
                  ConsolePanel(
                    entries: env.console,
                    onClear: () => ref.read(environmentProvider.notifier).clearConsole(),
                  ),
                ],
              ),
            ),
            Container(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 16),
              decoration: BoxDecoration(
                border: Border(
                  top: BorderSide(color: Theme.of(context).dividerColor, width: 0.5),
                ),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (blockerReason != null) ...[
                    Text(
                      blockerReason,
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 12,
                        color: Theme.of(context).textTheme.bodySmall?.color?.withValues(alpha: 0.7),
                      ),
                    ),
                    const SizedBox(height: 8),
                  ],
                  Row(
                    children: [
                      Expanded(
                        child: PillButton(
                          label: 'Inyectar',
                          backgroundColor: accent,
                          visualEnabled: canInject,
                          onPressed: env.injection.isRunning
                              ? null
                              : () async {
                                  if (selectedScript == null || !canInject) {
                                    await ref.read(environmentProvider.notifier).refreshAll();
                                    if (context.mounted && blockerReason != null) {
                                      _showMessage(context, blockerReason);
                                    }
                                    return;
                                  }
                                  final err = await ref
                                      .read(environmentProvider.notifier)
                                      .inject(selectedScript);
                                  if (err != null && context.mounted) {
                                    _showMessage(context, err);
                                  }
                                },
                        ),
                      ),
                      if (env.injection.isRunning) ...[
                        const SizedBox(width: 12),
                        Expanded(
                          child: PillButton(
                            label: 'Detener',
                            backgroundColor: const Color(0xFFFF3B30),
                            onPressed: () async {
                              await HapticFeedback.heavyImpact();
                              final err = await ref.read(environmentProvider.notifier).stop();
                              if (err != null && context.mounted) {
                                _showMessage(context, err);
                              }
                            },
                          ),
                        ),
                      ],
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _handlePrivilegeTap(
    BuildContext context,
    WidgetRef ref,
    PrivilegeStatus status,
  ) async {
    if (status.shizukuRunning && !status.shizukuPermissionGranted) {
      await requestAndGuideShizuku(context, ref);
    } else {
      await ref.read(environmentProvider.notifier).refreshAll();
    }
  }

  void _showImportMenu(BuildContext context, WidgetRef ref) {
    showModalBottomSheet<void>(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(18)),
      ),
      builder: (sheetCtx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                title: const Text('Importar archivo .lua', textAlign: TextAlign.center),
                onTap: () async {
                  Navigator.pop(sheetCtx);
                  final err = await ref.read(scriptsProvider.notifier).importFromFile();
                  if (err != null && context.mounted) {
                    _showMessage(context, err);
                  }
                },
              ),
              const Divider(),
              ListTile(
                title: const Text('Pegar código desde texto', textAlign: TextAlign.center),
                onTap: () {
                  Navigator.pop(sheetCtx);
                  _showPasteDialog(context, ref);
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showPasteDialog(BuildContext context, WidgetRef ref) {
    final nameCtrl = TextEditingController(text: 'nuevo_script.lua');
    final codeCtrl = TextEditingController();

    showDialog<void>(
      context: context,
      builder: (dialogCtx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        title: const Text('Nuevo script Lua'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: nameCtrl,
              decoration: const InputDecoration(labelText: 'Nombre del archivo'),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: codeCtrl,
              maxLines: 6,
              decoration: const InputDecoration(
                labelText: 'Código Lua',
                alignLabelWithHint: true,
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogCtx),
            child: const Text('Cancelar'),
          ),
          TextButton(
            onPressed: () async {
              final err = await ref
                  .read(scriptsProvider.notifier)
                  .importFromText(nameCtrl.text, codeCtrl.text);
              if (dialogCtx.mounted) Navigator.pop(dialogCtx);
              if (err != null && context.mounted) {
                _showMessage(context, err);
              }
            },
            child: const Text('Guardar'),
          ),
        ],
      ),
    );
  }

  void _showRenameDialog(BuildContext context, WidgetRef ref, LuaScript script) {
    final ctrl = TextEditingController(text: script.name);
    showDialog<void>(
      context: context,
      builder: (dialogCtx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        title: const Text('Renombrar script'),
        content: TextField(
          controller: ctrl,
          autofocus: true,
          decoration: const InputDecoration(labelText: 'Nuevo nombre'),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogCtx),
            child: const Text('Cancelar'),
          ),
          TextButton(
            onPressed: () async {
              final err = await ref.read(scriptsProvider.notifier).rename(script, ctrl.text);
              if (dialogCtx.mounted) Navigator.pop(dialogCtx);
              if (err != null && context.mounted) {
                _showMessage(context, err);
              }
            },
            child: const Text('Guardar'),
          ),
        ],
      ),
    );
  }

  void _showMessage(BuildContext context, String msg) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
  }
}

class _PrivilegeBanner extends StatelessWidget {
  final String message;
  final bool showAuthorizeShizuku;
  final String authorizeLabel;
  final VoidCallback onAuthorize;

  const _PrivilegeBanner({
    required this.message,
    required this.showAuthorizeShizuku,
    this.authorizeLabel = 'Autorizar',
    required this.onAuthorize,
  });

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Row(
          children: [
            Expanded(
              child: Text(message, style: const TextStyle(fontSize: 13)),
            ),
            if (showAuthorizeShizuku) ...[
              const SizedBox(width: 8),
              TextButton(
                onPressed: onAuthorize,
                child: Text(authorizeLabel),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
