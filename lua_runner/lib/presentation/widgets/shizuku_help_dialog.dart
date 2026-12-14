import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import '../providers/app_providers.dart';

Future<void> requestAndGuideShizuku(BuildContext context, WidgetRef ref) async {
  final res = await ref.read(environmentProvider.notifier).requestShizuku();
  if (!context.mounted) return;

  if (res.granted) {
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Shizuku autorizado correctamente.')),
    );
    return;
  }

  if (res.needsManualGrant || res.shizukuNotRunning) {
    final String title;
    if (!res.shizukuInstalled && res.shizukuNotRunning) {
      title = 'Shizuku no detectado';
    } else if (res.shizukuNotRunning) {
      title = 'Shizuku detenido';
    } else {
      title = 'Autorizar en Shizuku';
    }

    await showDialog<void>(
      context: context,
      builder: (dialogCtx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        title: Text(title),
        content: Text(res.message),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogCtx),
            child: const Text('Cerrar'),
          ),
          if (res.shizukuInstalled)
            TextButton(
              onPressed: () async {
                Navigator.pop(dialogCtx);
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
              },
              child: const Text('Abrir Shizuku'),
            ),
        ],
      ),
    );
    return;
  }

  ScaffoldMessenger.of(context).showSnackBar(
    SnackBar(
      content: Text(res.message),
      action: res.shizukuInstalled
          ? SnackBarAction(
              label: 'Abrir Shizuku',
              onPressed: () {
                ref.read(environmentProvider.notifier).openShizukuApp();
              },
            )
          : null,
    ),
  );
}
