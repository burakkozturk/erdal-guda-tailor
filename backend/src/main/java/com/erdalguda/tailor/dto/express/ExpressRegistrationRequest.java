package com.erdalguda.tailor.dto.express;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class ExpressRegistrationRequest {

    @Valid
    @NotNull
    private ExpressCustomerRequest customer;

    @Valid
    private ExpressMeasurementRequest measurement;

    @Valid
    @NotNull
    private ExpressOrderRequest order;
}
