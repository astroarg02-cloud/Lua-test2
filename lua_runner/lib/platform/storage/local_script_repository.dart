import 'dart:convert';
import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:path_provider/path_provider.dart';
import '../../core/errors/app_failure.dart';
import '../../domain/entities/lua_script.dart';
import '../../domain/repositories/script_repository.dart';

class LocalScriptRepository implements ScriptRepository {
  Future<Directory> _scriptsDir() async {
    final appDir = await getApplicationDocumentsDirectory();
    final dir = Directory('${appDir.path}/scripts');
    if (!await dir.exists()) {
      await dir.create(recursive: true);
    }
    return dir;
  }

  String _sanitizeName(String raw) {
    final cleaned = raw.trim().replaceAll(RegExp(r'[^a-zA-Z0-9._-]'), '_');
    if (cleaned.isEmpty) {
      throw const ValidationFailure('El nombre del script no es válido.');
    }
    return cleaned.endsWith('.lua') ? cleaned : '$cleaned.lua';
  }

  @override
  Future<List<LuaScript>> listScripts() async {
    try {
      final dir = await _scriptsDir();
      final entities = await dir.list().toList();
      final scripts = <LuaScript>[];
      for (final entity in entities) {
        if (entity is File && entity.path.endsWith('.lua')) {
          final stat = await entity.stat();
          final name = entity.uri.pathSegments.last;
          scripts.add(
            LuaScript(
              id: entity.path,
              name: name,
              path: entity.path,
              sizeBytes: stat.size,
              modifiedAt: stat.modified,
            ),
          );
        }
      }
      scripts.sort((a, b) => b.modifiedAt.compareTo(a.modifiedAt));
      return scripts;
    } catch (e) {
      if (e is AppFailure) rethrow;
      throw const StorageFailure('No se pudieron cargar los scripts guardados.');
    }
  }

  @override
  Future<LuaScript> importFromFilePicker() async {
    try {
      final picked = await FilePicker.pickFiles(
        type: FileType.any,
        allowMultiple: false,
        withData: true,
      );
      if (picked == null || picked.files.isEmpty) {
        throw const ValidationFailure('Selección cancelada.');
      }
      final file = picked.files.first;
      final sourcePath = file.path;
      final String content;
      if (sourcePath != null) {
        content = await File(sourcePath).readAsString();
      } else if (file.bytes != null) {
        content = utf8.decode(file.bytes!);
      } else {
        throw const StorageFailure('No se pudo leer el archivo seleccionado.');
      }
      return await importFromText(name: file.name, content: content);
    } catch (e) {
      if (e is AppFailure) rethrow;
      throw const StorageFailure('Error al importar el archivo.');
    }
  }

  @override
  Future<LuaScript> importFromText({
    required String name,
    required String content,
  }) async {
    if (content.trim().isEmpty) {
      throw const ValidationFailure('El contenido del script está vacío.');
    }
    try {
      final dir = await _scriptsDir();
      final safeName = _sanitizeName(name);
      var target = File('${dir.path}/$safeName');
      if (await target.exists()) {
        final stem = safeName.substring(0, safeName.length - 4);
        target = File('${dir.path}/${stem}_${DateTime.now().millisecondsSinceEpoch}.lua');
      }
      await target.writeAsString(content);
      final stat = await target.stat();
      return LuaScript(
        id: target.path,
        name: target.uri.pathSegments.last,
        path: target.path,
        sizeBytes: stat.size,
        modifiedAt: stat.modified,
      );
    } catch (e) {
      if (e is AppFailure) rethrow;
      throw const StorageFailure('No se pudo guardar el script en almacenamiento privado.');
    }
  }

  @override
  Future<LuaScript> renameScript(LuaScript script, String newName) async {
    try {
      final dir = await _scriptsDir();
      final safeName = _sanitizeName(newName);
      final targetPath = '${dir.path}/$safeName';
      if (targetPath == script.path) return script;
      if (await File(targetPath).exists()) {
        throw const ValidationFailure('Ya existe un script con ese nombre.');
      }
      final renamed = await File(script.path).rename(targetPath);
      final stat = await renamed.stat();
      return LuaScript(
        id: renamed.path,
        name: safeName,
        path: renamed.path,
        sizeBytes: stat.size,
        modifiedAt: stat.modified,
      );
    } catch (e) {
      if (e is AppFailure) rethrow;
      throw const StorageFailure('No se pudo renombrar el script.');
    }
  }

  @override
  Future<void> deleteScript(LuaScript script) async {
    try {
      final f = File(script.path);
      if (await f.exists()) {
        await f.delete();
      }
    } catch (_) {
      throw const StorageFailure('No se pudo eliminar el script.');
    }
  }
}
