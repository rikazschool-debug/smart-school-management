export type ProviderAcceptanceFixture = {
  isolated: true;
  users: [
    { id: string; email: string; password: string },
    { id: string; email: string; password: string },
    ...{ id: string; email: string; password: string }[],
  ];
  acctOld: string;
  liveAcct: string;
  liveEvt: string;
  liveOrg: string;
  liveOwner: string;
  meeting: string;
  nid: string;
  phone: string;
  schoolB: string;
};
