// Romanian day.month.year without leading zeros, e.g. 3.12.2026
// (toLocaleDateString('ro-RO') always pads to 03.12.2026).
export const formatDay = (d) => `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;

const SerializeDate = stringDate => {
    const d = new Date(stringDate);
    return isNaN(d) ? '' : formatDay(d);
}

export default SerializeDate;
