"""Build the exact self-contained native engineering package (no user data)."""
import argparse
import ast
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SCRIPTS = (
    "run_rf_job.py", "calibration_engine.py", "characterize_cal_kit.py",
    "compare_kit_calibration.py", "characterize_load_network.py", "characterize_thru_models.py", "characterize_short_models.py",
    "estimate_switch_terms.py", "characterize_line_impedance.py",
    "multiport_line.py", "multiport_solt.py", "export_data_based_response.py",
    "verify_instrument_entries.py", "convert_wave_matrices.py",
    "characterize_stepped_impedance.py", "ieee370_deembedding.py",
    "automatic_kit_job.py", "auto_characterize_cal_kit.py",
    "automatic_kit_batch_job.py", "auto_kit_batch.py", "automatic_solt_job.py",
)
FILES = (*SCRIPTS, "requirements-calibration.txt", "run-calibration.ps1",
         "LOCAL_CALIBRATION_GUIDE.txt")

def stage(destination):
    destination = Path(destination)
    # Check static local imports and all literal dispatch targets before publishing.
    modules = {Path(p).stem for p in SCRIPTS}
    local = {p.stem for p in ROOT.glob("*.py")}
    for name in SCRIPTS:
        parsed = ast.parse((ROOT / name).read_text(encoding="utf-8"), filename=name)
        for node in ast.walk(parsed):
            imports = ([node.module] if isinstance(node, ast.ImportFrom)
                       else [a.name for a in node.names] if isinstance(node, ast.Import) else [])
            for module in imports:
                if module and module.split(".")[0] in local:
                    assert module.split(".")[0] in modules, (name, module)
            if name == "run_rf_job.py" and isinstance(node, ast.Constant):
                if isinstance(node.value, str) and node.value.endswith(".py"):
                    assert node.value in SCRIPTS, node.value
    destination.mkdir(parents=True, exist_ok=False)
    for name in FILES:
        shutil.copyfile(ROOT / name, destination / name)
    return destination

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    print(stage(parser.parse_args().destination))


