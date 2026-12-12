# Advent of Code 2026 (Python)

## Activar el entorno virtual (PowerShell)

```powershell
cd 2026
.\.venv\Scripts\Activate.ps1
```

## Ejecutar un día

```powershell
python day01/solution.py
```

También puedes ejecutarlo sin activar el entorno con `uv`:

```powershell
uv run day01/solution.py
```

## Crear un nuevo día

```powershell
python new_day.py 2
```

Esto crea `day02/` con `solution.py`, `input.txt` y `example.txt`.

## Instalar paquetes (opcional)

```powershell
uv add numpy networkx
```
