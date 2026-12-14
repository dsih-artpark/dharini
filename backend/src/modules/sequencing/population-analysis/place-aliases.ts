/**
 * Other names for states and districts, keyed by LGD code, used when
 * matching NCBI's free-text place (geo_loc_name) to the `regions` table.
 *
 * The regions table uses current, often local-language names ("Kataka",
 * "Anugola", "Ahilyanagar"), while GenBank records use whatever the
 * submitter wrote ("Cuttack", "Angul", "Ahmednagar"). Two sources:
 *  - the names in web/public/data/india-states.json and india-districts.json
 *    wherever they differ from the regions table (same LGD code), and
 *  - well-known older or English names, each checked to name exactly one
 *    district in the regions table.
 *
 * A name shared by districts in different states (e.g. Aurangabad, Balrampur)
 * is kept: the matcher only trusts it when the place text also names the state.
 */
export const STATE_ALIASES: Record<string, string[]> = {
  '5': ['Uttaranchal'],
  '21': ['Orissa'],
  '34': ['Pondicherry'],
  '35': ['Andaman & Nicobar'],
  '38': ['Dadra, Nagar Haveli, Daman & Diu'],
};

export const DISTRICT_ALIASES: Record<string, string[]> = {
  '21': ['Lahul And Spiti'],
  '56': ['Udam Singh Nagar'],
  '62': ['Gurgaon'],
  '120': ['Allahabad'],
  '140': ['Faizabad'],
  '164': ['Maharajganj'],
  '178': ['Sant Kabeer Nagar'],
  '181': ['Shravasti'],
  '267': ['Saiha'],
  '293': ['Karimganj'],
  '303': ['24 Paraganas North'],
  '304': ['24 Paraganas South'],
  '310': ['Dinajpur Dakshin'],
  '311': ['Dinajpur Uttar'],
  '316': ['Maldah'],
  '317': ['Medinipur East'],
  '318': ['Medinipur West'],
  '344': ['Angul', 'Anugul'],
  '346': ['Balasore'],
  '347': ['Bargarh'],
  '350': ['Cuttack'],
  '351': ['Deogarh'],
  '356': ['Jajapur'],
  '359': ['Kandhamal'],
  '360': ['Kendrapara'],
  '361': ['Keonjhar'],
  '367': ['Nayagarh'],
  '372': ['Sonepur'],
  '373': ['Sundargarh'],
  '376': ['Dantewada'],
  '381': ['Kanker'],
  '382': ['Kabirdham'],
  '405': ['East Nimar'],
  '409': ['Hoshangabad'],
  '414': ['Khargone'],
  '418': ['Narsinghpur'],
  '438': ['Ahmadabad'],
  '444': ['Dang'],
  '445': ['Dohad'],
  '461': ['Baroda'],
  '466': ['Ahmednagar'],
  '469': ['Aurangabad'],
  '488': ['Osmanabad'],
  '502': ['Anantapur'],
  '504': ['Y.S.R.'],
  '515': ['Spsr Nellore'],
  '520': ['Visakhapatanam'],
  '525': ['Bangalore', 'Bangalore Urban'],
  '526': ['Bangalore Rural'],
  '527': ['Belgaum'],
  '528': ['Bellary'],
  // Also the current name of a Chhattisgarh district (636): only used when
  // the text names Karnataka.
  '530': ['Bijapur'],
  '531': ['Chamarajanagara'],
  '532': ['Chikmagalur'],
  '535': ['Davangere'],
  '538': ['Gulbarga'],
  '545': ['Mysore'],
  '547': ['Shimoga'],
  '548': ['Tumkur'],
  '574': ['Kanchipuram'],
  '594': ['Tuticorin'],
  '596': ['Villupuram'],
  '600': ['Pondicherry'],
  '604': ['Mewat'],
  '631': ['Ramanagara'],
  '644': ['Baloda Bazar'],
  '649': ['Balrampur'],
  '701': ['Charki Dadri'],
  '734': ['Gaurella Pendra Marwahi'],
  '738': ['Vijayanagar'],
  '747': ['Konaseema'],
  '759': ['Khairgarh Chhuikhadan Gandai'],
  '760': ['Manendragarh Chirimiri Bharatpur'],
};
