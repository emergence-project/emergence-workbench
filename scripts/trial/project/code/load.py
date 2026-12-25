"""Read the decay measurement."""
import csv


def load(path="data/decay.csv"):
    """Return the lists (time_s, counts) of every row."""
    times, counts = [], []
    with open(path, newline="") as f:
        for row in csv.DictReader(f):
            times.append(float(row["time_s"]))
            counts.append(float(row["counts"]))
    return times, counts
