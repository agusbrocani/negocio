"""Hook PreToolUse: frena un commit o un push que deje a una IA como autora.

Recibe por stdin el JSON de Claude Code. Termina con 2 para frenar, y el motivo va por stderr.
Antes de un commit mira el mensaje y con que identidad se va a firmar. Antes de un push mira los
commits que todavia no se subieron. Solo necesita Python 3 y git.
"""
import json
import re
import shlex
import subprocess
import sys
from pathlib import Path

IA = (r'(?:claude(?: (?:code|opus|sonnet|haiku|fable|mythos)\b[^<\n]*)?|(?:openai )?codex|chatgpt|'
      r'(?:github )?copilot|gemini[\w-]*|cursor(?: agent)?)(?:\[bot\])?')
CORREO_IA = r'[^<\n]*<[^>\n]*@(?:anthropic|openai)\.com>'
FIRMA = re.compile(rf'^\s*(?:{IA}\s*<|{CORREO_IA})', re.I)
# Un pie ocupa su propia linea. Asi, un mensaje que habla de Claude no se confunde con una firma
PIE = r'(?:^|["\'])[^\w\n]*'
MARCAS = [
    re.compile(rf'co-authored-by:\s*(?:{IA}\s*<[^\n]*|{CORREO_IA})', re.I),
    re.compile(rf'{PIE}(?:generated|created|made)[ -](?:with|by):?\s*\[?{IA}\b', re.I | re.M),
    re.compile(rf'{PIE}(?:generado|creado|hecho) (?:con|por) \[?{IA}\b', re.I | re.M),
    re.compile(r'https://claude\.ai/code/\S+', re.I),
]

INICIO = r'(?:^|[\n;&|(])\s*'
VALOR = r'(?:"[^"]*"|\'[^\']*\'|[^\s;&|]+)'
# git con sus opciones, como -C carpeta o -c clave=valor, y el subcomando
GIT = re.compile(rf'{INICIO}(?:\w+={VALOR}?\s+)*git(?P<opciones>(?:\s+(?:-[Cc]\s+{VALOR}|--?[\w-]+(?:={VALOR})?))*)'
                 r'\s+(?P<accion>commit|merge|cherry-pick|revert|rebase|push)(?![\w-])(?P<resto>[^\n;&|]*)')
CD = re.compile(rf'{INICIO}cd\s+(?P<carpeta>{VALOR})')
HEREDOC = re.compile(r'(<<-?\s*(["\']?)(\w+)\2[^\n]*\n)(.*?)(?=\n\s*\3\b)', re.S)
COMILLAS = re.compile(r'"(?:\\.|[^"\\])*"|\'[^\']*\'', re.S)


def tapar(comando):
    """Cambia por x los textos, sin mover posiciones, para no leer un mensaje como si fuera un comando."""
    comando = HEREDOC.sub(lambda m: m[1] + 'x' * len(m[4]), comando)
    return COMILLAS.sub(lambda m: m[0][0] + 'x' * (len(m[0]) - 2) + m[0][-1], comando)


def git(carpeta, *args):
    r = subprocess.run(['git', '-C', str(carpeta), *args], capture_output=True, text=True,
                       encoding='utf-8', errors='replace')
    return r.stdout.strip() if r.returncode == 0 else None


def partir(texto):
    try:
        partes = shlex.split(texto, posix=sys.platform != 'win32')  # en Windows, la barra invertida es parte de la ruta
    except ValueError:
        partes = texto.split()
    return [p.strip('"\'') for p in partes]


def ruta(texto):
    texto = texto.strip('"\'')
    if sys.platform == 'win32':  # Git Bash escribe C:/ como /c/
        texto = re.sub(r'^/([a-zA-Z])(?=/|$)', r'\1:/', texto)
    return Path(texto).expanduser()


def carpeta_de(comando, tapado, uso, cwd):
    """Carpeta donde corre git: la de los cd anteriores y la de -C."""
    carpeta = Path(cwd)
    for m in CD.finditer(tapado, 0, uso.start('accion')):
        carpeta /= ruta(comando[slice(*m.span('carpeta'))])
    opciones = partir(comando[slice(*uso.span('opciones'))])
    for clave, valor in zip(opciones, opciones[1:]):
        if clave == '-C':
            carpeta /= ruta(valor)
    return carpeta


def marca_en(texto):
    return next((m[0].strip(' \n"\'') for m in (r.search(texto) for r in MARCAS) if m), None)


def revisar_commit(comando, uso, carpeta):
    marca = marca_en(comando[uso.start():])
    if marca:
        return f'el mensaje tiene una marca de IA: "{marca}". Escribirlo sin ella'
    if re.search(r'user\.email=|GIT_AUTHOR_EMAIL=', comando):
        return None  # la identidad va en el comando: la controla el push
    for rol in ('GIT_AUTHOR_IDENT', 'GIT_COMMITTER_IDENT'):
        firma = git(carpeta, 'var', rol) or ''
        if FIRMA.search(firma):
            return (f'git va a firmar como {firma.rsplit(" ", 2)[0]}. Configurar en este repositorio el user.name '
                    'y el user.email del usuario, que suelen estar en git log')
    return None


def revisar_push(comando, uso, carpeta):
    refs = ['HEAD']
    for a in partir(comando[slice(*uso.span('resto'))]):
        if a in ('--all', '--branches', '--mirror'):
            refs.append('--branches')
        elif not a.startswith('-'):
            ref = a.lstrip('+').split(':')[0]
            if ref and git(carpeta, 'rev-parse', '-q', '--verify', ref + '^{commit}'):
                refs.append(ref)
    salida = git(carpeta, 'log', '--format=%h%x1f%an <%ae>%x1f%cn <%ce>%x1f%B%x1e', *refs, '--not', '--remotes')
    if salida is None:
        return f'no se pudieron revisar los commits de {carpeta}. Hacer el push desde la carpeta del repositorio'
    for registro in filter(None, (r.strip('\n') for r in salida.split('\x1e'))):
        sha, autor, committer, mensaje = registro.split('\x1f')
        marca = next((f for f in (autor, committer) if FIRMA.search(f)), None) or marca_en(mensaje)
        if marca:
            return f'el commit {sha} tiene una marca de IA: "{marca}". Corregirlo antes de subirlo'
    return None


def revisar(comando, cwd):
    tapado = tapar(comando)
    usos = list(GIT.finditer(tapado))
    if len({uso['accion'] == 'push' for uso in usos}) == 2:
        return 'el commit y el push van en comandos separados, para revisar el commit antes de subirlo'
    for uso in usos:
        carpeta = carpeta_de(comando, tapado, uso, cwd)
        control = revisar_push if uso['accion'] == 'push' else revisar_commit
        motivo = control(comando, uso, carpeta)
        if motivo:
            return motivo
    return None


if __name__ == '__main__':
    sys.stdin.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')
    entrada = json.load(sys.stdin)
    motivo = revisar(entrada.get('tool_input', {}).get('command') or '', entrada.get('cwd') or '.')
    if motivo:
        print(f'Frenado: {motivo}.', file=sys.stderr)
        sys.exit(2)
