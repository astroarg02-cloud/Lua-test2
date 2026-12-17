import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/logging/app_logger.dart';
import '../../core/theme/app_theme.dart';
import '../../domain/entities/access_state.dart';
import '../../domain/entities/privilege_status.dart';
import '../providers/access_provider.dart';
import '../providers/app_providers.dart';
import '../widgets/shizuku_help_dialog.dart';

class SettingsScreen extends ConsumerWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final settings = ref.watch(settingsProvider);
    final env = ref.watch(environmentProvider);
    final access = ref.watch(accessProvider);
    final notifier = ref.read(settingsProvider.notifier);

    return Scaffold(
      appBar: AppBar(title: const Text('Ajustes')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          const _SectionTitle('VÍA DE PRIVILEGIOS'),
          Card(
            child: Column(
              children: [
                RadioGroup<PrivilegeMode>(
                  groupValue: settings.privilegeMode,
                  onChanged: (val) async {
                    if (val == null) return;
                    await notifier.update(settings.copyWith(privilegeMode: val));
                    await ref.read(environmentProvider.notifier).refreshAll();
                    if (!context.mounted) return;
                    if (val == PrivilegeMode.shizuku) {
                      final latest = ref.read(environmentProvider).privilege;
                      if (latest.active != ActivePrivilege.shizuku) {
                        await requestAndGuideShizuku(context, ref);
                      }
                    }
                  },
                  child: Column(
                    children: [
                      for (int i = 0; i < PrivilegeMode.values.length; i++) ...[
                        if (i > 0) const Divider(indent: 16),
                        RadioListTile<PrivilegeMode>(
                          title: Text(PrivilegeMode.values[i].label),
                          value: PrivilegeMode.values[i],
                        ),
                      ],
                    ],
                  ),
                ),
                if (settings.privilegeMode == PrivilegeMode.shizuku &&
                    env.privilege.active != ActivePrivilege.shizuku) ...[
                  const Divider(indent: 16),
                  ListTile(
                    title: const Text('Estado de Shizuku'),
                    subtitle: Text(env.privilege.message),
                    trailing: TextButton(
                      onPressed: () async {
                        if (env.privilege.shizukuRunning) {
                          await requestAndGuideShizuku(context, ref);
                        } else if (env.privilege.shizukuInstalled) {
                          final opened = await ref
                              .read(environmentProvider.notifier)
                              .openShizukuApp();
                          if (!opened && context.mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(
                                content: Text('No se pudo abrir la aplicación Shizuku.'),
                              ),
                            );
                          }
                        } else {
                          await ref.read(environmentProvider.notifier).refreshAll();
                        }
                      },
                      child: Text(
                        env.privilege.shizukuRunning
                            ? 'Autorizar'
                            : (env.privilege.shizukuInstalled
                                ? 'Abrir Shizuku'
                                : 'Reintentar'),
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 18),
          const _SectionTitle('PAQUETE DESTINO'),
          Card(
            child: RadioGroup<String>(
              groupValue: settings.targetPackage,
              onChanged: (val) {
                if (val != null) notifier.update(settings.copyWith(targetPackage: val));
              },
              child: const Column(
                children: [
                  RadioListTile<String>(
                    title: Text('Free Fire'),
                    subtitle: Text('com.dts.freefireth'),
                    value: 'com.dts.freefireth',
                  ),
                  Divider(indent: 16),
                  RadioListTile<String>(
                    title: Text('Free Fire Max'),
                    subtitle: Text('com.dts.freefiremax'),
                    value: 'com.dts.freefiremax',
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 18),
          const _SectionTitle('SEGUNDO PLANO Y WATCHDOG'),
          Card(
            child: Column(
              children: [
                SwitchListTile.adaptive(
                  title: const Text('Mantener en segundo plano'),
                  subtitle: const Text('Reinicia el proceso si finaliza inesperadamente'),
                  value: settings.keepAliveInBackground,
                  onChanged: (val) {
                    notifier.update(settings.copyWith(keepAliveInBackground: val));
                  },
                ),
                const Divider(indent: 16),
                ListTile(
                  title: const Text('Reintentos del watchdog'),
                  subtitle: Text('${settings.watchdogRetries} reintentos con backoff'),
                  trailing: DropdownButton<int>(
                    value: settings.watchdogRetries,
                    underline: const SizedBox.shrink(),
                    items: List.generate(
                      6,
                      (i) => DropdownMenuItem(value: i, child: Text('$i')),
                    ),
                    onChanged: (val) {
                      if (val != null) {
                        notifier.update(settings.copyWith(watchdogRetries: val));
                      }
                    },
                  ),
                ),
                const Divider(indent: 16),
                ListTile(
                  title: const Text('Exclusión de optimización de batería'),
                  subtitle: Text(
                    env.batteryIgnored
                        ? 'Activada: el sistema no suspenderá el servicio en segundo plano.'
                        : 'Desactivada: Android puede detener el servicio al cambiar al juego.',
                  ),
                  trailing: TextButton(
                    onPressed: env.batteryIgnored
                        ? null
                        : () => _confirmBatteryDialog(context, ref),
                    child: Text(env.batteryIgnored ? 'Activa' : 'Solicitar'),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 18),
          const _SectionTitle('APARIENCIA Y REGISTRO'),
          Card(
            child: Column(
              children: [
                ListTile(
                  title: const Text('Color de acento'),
                  trailing: DropdownButton<AccentOption>(
                    value: settings.accent,
                    underline: const SizedBox.shrink(),
                    items: AccentOption.values
                        .map((a) => DropdownMenuItem(value: a, child: Text(a.label)))
                        .toList(),
                    onChanged: (val) {
                      if (val != null) notifier.update(settings.copyWith(accent: val));
                    },
                  ),
                ),
                const Divider(indent: 16),
                ListTile(
                  title: const Text('Nivel de log interno'),
                  trailing: DropdownButton<AppLogLevel>(
                    value: settings.logLevel,
                    underline: const SizedBox.shrink(),
                    items: AppLogLevel.values
                        .map((l) => DropdownMenuItem(value: l, child: Text(l.label)))
                        .toList(),
                    onChanged: (val) {
                      if (val != null) notifier.update(settings.copyWith(logLevel: val));
                    },
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 18),
          const _SectionTitle('ACCESO SEIS6'),
          Card(
            child: Column(
              children: [
                ListTile(
                  title: Text(
                    access.phase == AccessGatePhase.freeAccess
                        ? 'Modo: Acceso libre'
                        : 'Modo: Con llave',
                  ),
                  subtitle: Text(
                    access.activeLicense != null
                        ? 'Llave: ${access.activeLicense!.code} (${access.activeLicense!.isLifetime ? 'LIFETIME' : 'Vence ${access.activeLicense!.expiresAtLabel}'})'
                        : (access.statusMessage ?? 'Conectado con Seis6'),
                  ),
                  trailing: TextButton(
                    onPressed: () async {
                      await ref
                          .read(accessProvider.notifier)
                          .checkAccess(silentIfAuthorized: false);
                    },
                    child: const Text('Verificar'),
                  ),
                ),
                if (access.activeLicense != null) ...[
                  const Divider(indent: 16),
                  ListTile(
                    title: const Text('Cambiar llave de acceso'),
                    subtitle: const Text(
                      'Cierra la licencia actual para ingresar otra llave',
                    ),
                    trailing: TextButton(
                      onPressed: () async {
                        Navigator.of(context).pop();
                        await ref.read(accessProvider.notifier).clearKeyAndLock();
                      },
                      child: const Text('Cambiar'),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  void _confirmBatteryDialog(BuildContext context, WidgetRef ref) {
    showDialog<void>(
      context: context,
      builder: (dialogCtx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        title: const Text('Optimización de batería'),
        content: const Text(
          'Mientras el juego está en primer plano, Android puede limitar o cerrar servicios en segundo plano para ahorrar energía. Excluir esta aplicación evita que el script se detenga de forma inesperada.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogCtx),
            child: const Text('Cancelar'),
          ),
          TextButton(
            onPressed: () async {
              Navigator.pop(dialogCtx);
              final err = await ref
                  .read(environmentProvider.notifier)
                  .requestBatteryExclusion();
              if (err != null && context.mounted) {
                ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(err)));
              }
            },
            child: const Text('Continuar'),
          ),
        ],
      ),
    );
  }
}

class _SectionTitle extends StatelessWidget {
  final String text;
  const _SectionTitle(this.text);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(left: 4, bottom: 8),
      child: Text(
        text,
        style: const TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w600,
          letterSpacing: 0.6,
        ),
      ),
    );
  }
}
