"""Arena dimensions in metres. Match stage::rig and play::scenery::tower_at."""
CELL = 1.3
COLS, ROWS = 7, 7  # per team
HX, HZ = CELL * COLS, CELL * ROWS / 2
LINE = -2 * CELL
MAIN_X, SIDE_X = HX + 1.12, HX + .65
UPPER_Z, LOWER_Z = -3.4, 3.45
TOWERS = [(s * x, z, k) for s in (-1, 1) for x, z, k in
          ((MAIN_X, 0, 1.), (SIDE_X, UPPER_Z, 2.3 / 3), (SIDE_X, LOWER_Z, 2.3 / 3))]
