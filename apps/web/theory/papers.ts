/** Every source that the chapters name. Checked one by one against the publisher's record: authors, title, pages, year. */
export interface Paper{readonly who:string;readonly title:string;readonly where:string;readonly doi?:string;readonly about:'波和參數'|'誤差模型'|'校正方法'|'去嵌入和焊墊'}
const MTT='IEEE Trans. Microw. Theory Tech.',IM='IEEE Trans. Instrum. Meas.',MGWL='IEEE Microw. Guided Wave Lett.',ARFTG='ARFTG Conference Digest';
export const PAPERS={
 kurokawa:{who:'K. Kurokawa',title:'Power waves and the scattering matrix',where:MTT+', vol. 13, no. 2, pp. 194–202, 1965',doi:'10.1109/TMTT.1965.1125964',about:'波和參數'},
 frickey:{who:'D. A. Frickey',title:'Conversions between S, Z, Y, h, ABCD, and T parameters which are valid for complex source and load impedances',where:MTT+', vol. 42, no. 2, pp. 205–211, 1994',doi:'10.1109/22.275248',about:'波和參數'},
 eisenstadt:{who:'W. R. Eisenstadt, Y. Eo',title:'S-parameter-based IC interconnect transmission line characterization',where:'IEEE Trans. Compon. Hybrids Manuf. Technol., vol. 15, no. 4, pp. 483–490, 1992',doi:'10.1109/33.159877',about:'波和參數'},
 impedance:{who:'R. B. Marks, D. F. Williams',title:'Characteristic impedance determination using propagation constant measurement',where:MGWL+', vol. 1, no. 6, pp. 141–143, 1991',doi:'10.1109/75.91092',about:'波和參數'},
 capacitance:{who:'D. F. Williams, R. B. Marks',title:'Transmission line capacitance measurement',where:MGWL+', vol. 1, no. 9, pp. 243–245, 1991',doi:'10.1109/75.84601',about:'波和參數'},
 kruppa:{who:'W. Kruppa, K. F. Sodomsky',title:'An explicit solution for the scattering parameters of a linear two-port measured with an imperfect test set',where:MTT+', vol. 19, no. 1, pp. 122–123, 1971',doi:'10.1109/TMTT.1971.1127466',about:'誤差模型'},
 rehnmark:{who:'S. Rehnmark',title:'On the calibration process of automatic network analyzer systems',where:MTT+', vol. 22, no. 4, pp. 457–458, 1974',doi:'10.1109/TMTT.1974.1128250',about:'誤差模型'},
 speciale:{who:'R. A. Speciale',title:'Projective matrix transformations in microwave network theory',where:'IEEE MTT-S Int. Microw. Symp. Dig., pp. 510–512, 1981',doi:'10.1109/MWSYM.1981.1129979',about:'誤差模型'},
 switching:{who:'R. B. Marks',title:'Formulations of the basic vector network analyzer error model including switch-terms',where:'50th '+ARFTG+', pp. 115–126, 1997',doi:'10.1109/ARFTG.1997.327265',about:'誤差模型'},
 trl:{who:'G. F. Engen, C. A. Hoer',title:'Thru-reflect-line: An improved technique for calibrating the dual six-port automatic network analyzer',where:MTT+', vol. 27, no. 12, pp. 987–993, 1979',doi:'10.1109/TMTT.1979.1129778',about:'校正方法'},
 tmr:{who:'H.-J. Eul, B. Schiek',title:'Thru-Match-Reflect: One result of a rigorous theory for de-embedding and network analyzer calibration',where:'18th European Microwave Conference, pp. 909–914, 1988',doi:'10.1109/EUMA.1988.333924',about:'校正方法'},
 selfcal:{who:'H.-J. Eul, B. Schiek',title:'A generalized theory and new calibration procedures for network analyzer self-calibration',where:MTT+', vol. 39, no. 4, pp. 724–731, 1991',doi:'10.1109/22.76439',about:'校正方法'},
 davidson:{who:'A. Davidson, K. Jones, E. Strid',title:'LRM and LRRM calibrations with automatic determination of load inductance',where:'36th '+ARFTG+', pp. 57–63, 1990',doi:'10.1109/ARFTG.1990.323996',about:'校正方法'},
 multiline:{who:'R. B. Marks',title:'A multiline method of network analyzer calibration',where:MTT+', vol. 39, no. 7, pp. 1205–1215, 1991',doi:'10.1109/22.85388',about:'校正方法'},
 solr:{who:'A. Ferrero, U. Pisani',title:'Two-port network analyzer calibration using an unknown ‘thru’',where:MGWL+', vol. 2, no. 12, pp. 505–507, 1992',doi:'10.1109/75.173410',about:'校正方法'},
 probe:{who:'D. F. Williams, R. B. Marks',title:'LRM probe-tip calibrations using nonideal standards',where:MTT+', vol. 43, no. 2, pp. 466–469, 1995',doi:'10.1109/22.348112',about:'校正方法'},
 lrrm:{who:'F. Purroy, L. Pradell',title:'New theoretical analysis of the LRRM calibration technique for vector network analyzers',where:IM+', vol. 50, no. 5, pp. 1307–1314, 2001',doi:'10.1109/19.963202',about:'校正方法'},
 revealed:{who:'D. C. DeGroot, J. A. Jargon, R. B. Marks',title:'Multiline TRL revealed',where:'60th '+ARFTG+', pp. 131–155, 2002',doi:'10.1109/ARFTGF.2002.1218696',about:'校正方法'},
 weighting:{who:'Z. Hatab, M. Gadringer, W. Bösch',title:'Improving the reliability of the multiline TRL calibration algorithm',where:'98th ARFTG Microwave Measurement Conference, pp. 1–5, 2022',doi:'10.1109/ARFTG52954.2022.9844064',about:'校正方法'},
 propagated:{who:'Z. Hatab, M. E. Gadringer, W. Bösch',title:'Propagation of linear uncertainties through multiline thru-reflect-line calibration',where:IM+', vol. 72, pp. 1–9, 2023',doi:'10.1109/TIM.2023.3296123',about:'校正方法'},
 koolen:{who:'M. C. A. M. Koolen, J. A. M. Geelen, M. P. J. G. Versleijen',title:'An improved de-embedding technique for on-wafer high-frequency characterization',where:'Proc. IEEE Bipolar Circuits and Technology Meeting, pp. 188–191, 1991',doi:'10.1109/BIPOL.1991.160985',about:'去嵌入和焊墊'},
 yau:{who:'K. H. K. Yau, I. Sarkas, A. Tomkins, P. Chevalier, S. P. Voinigescu',title:'On-wafer S-parameter de-embedding of silicon active and passive devices up to 170 GHz',where:'IEEE MTT-S Int. Microw. Symp. Dig., pp. 600–603, 2010',doi:'10.1109/MWSYM.2010.5518218',about:'去嵌入和焊墊'},
 kit:{who:'D. F. Williams 等 10 人',title:'Calibration-kit design for millimeter-wave silicon integrated circuits',where:MTT+', vol. 61, no. 7, pp. 2685–2694, 2013',doi:'10.1109/TMTT.2013.2265685',about:'去嵌入和焊墊'},
 transistor:{who:'D. F. Williams 等 10 人',title:'Calibrations for millimeter-wave silicon transistor characterization',where:MTT+', vol. 62, no. 3, pp. 658–668, 2014',doi:'10.1109/TMTT.2014.2300839',about:'去嵌入和焊墊'},
 ellison:{who:'J. Ellison, S. B. Smith, S. Agili',title:'Using a 2x-thru standard to achieve accurate de-embedding of measurements',where:'Microw. Opt. Technol. Lett., vol. 62, no. 2, pp. 675–682, 2020',doi:'10.1002/mop.32098',about:'去嵌入和焊墊'},
 ieee370:{who:'IEEE',title:'IEEE Standard for Electrical Characterization of Printed Circuit Board and Related Interconnects at Frequencies up to 50 GHz',where:'IEEE Std 370-2020',doi:'10.1109/IEEESTD.2021.9316329',about:'去嵌入和焊墊'},
 solder:{who:'S.-Y. Tang, Q.-H. Xiao, T.-H. Song, X.-C. Wei',title:'Influence of solder on de-embedded capacitance',where:'Asia-Pacific Int. Symp. Electromagn. Compat. (APEMC), pp. 186–188, 2022',doi:'10.1109/APEMC53576.2022.9888371',about:'去嵌入和焊墊'},
} as const satisfies Record<string,Paper>;
export type PaperId=keyof typeof PAPERS;
